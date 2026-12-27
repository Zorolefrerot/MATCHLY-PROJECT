/* ============================================================
   MATCHLY — Boucle de jeu (monde + caméra + entrées + rendu)
   ------------------------------------------------------------
   Relie world.js, engine.js, renderer.js et l'interface (game.js).
   ============================================================ */
(function (global) {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const RENDER_DISTANCE = 5;      // en morceaux
  const MESH_BUDGET = 2;          // morceaux remaillés par image (évite les à-coups)

  const state = {
    world: null,
    engine: null,
    renderer: null,
    running: false,
    lastFrame: 0,
    frame: 0,
    fps: 0,
    fpsAccum: 0,
    fpsFrames: 0,
    pointerLocked: false,
    touchMode: false,
    highlight: null,
    error: null,
  };

  global.MATCHLY_GAME = state;

  /* ---------------- amorçage ---------------- */

  async function init(canvas) {
    if (state.renderer) return state;
    try {
      const seed = (Math.random() * 0xffffffff) >>> 0;
      state.world = new global.MCWorld.World(seed);
      state.engine = new global.MCEngine.GameEngine(state.world, {
        onEvent: handleEngineEvent,
      });
      state.renderer = new global.MCRenderer.Renderer(canvas, {
        fov: 70,
        renderDistance: RENDER_DISTANCE,
      });

      // atlas de textures
      const atlasCanvas = document.createElement("canvas");
      const cells = await global.MCRenderer.buildAtlas(atlasCanvas, global.MC.textures);
      state.renderer.setAtlas(atlasCanvas, cells);
      state.atlasCells = cells;

      // position de départ : au-dessus du terrain
      state.engine.teleportToSurface(0.5, 0.5);
      state.engine.player.y += 1;

      bindInput(canvas);
      state.running = true;
      state.lastFrame = performance.now();
      requestAnimationFrame(frame);
      return state;
    } catch (error) {
      state.error = error;
      console.error("[Matchly] Initialisation impossible", error);
      const fallback = $("#glFallback");
      if (fallback) {
        fallback.style.display = "flex";
        $("#glFallbackMessage").textContent =
          "WebGL n'est pas disponible sur cet appareil. Active l'accélération graphique ou teste sur un autre navigateur.";
      }
      throw error;
    }
  }

  /* ---------------- événements du moteur ---------------- */

  function handleEngineEvent(type, payload) {
    const game = global.MATCHLY_APP_STATE;
    if (!game) return;
    switch (type) {
      case "break":
        game.addToInventory(payload.id, 1);
        game.showToast("BlocCollecté");
        break;
      case "place":
        game.playSound("place");
        break;
      case "mining":
        game.setMiningProgress(payload ? payload.progress : 0);
        break;
      case "jump":
        game.playSound("jump");
        break;
      case "land":
        game.playSound("land");
        break;
      default:
        break;
    }
  }

  /* ---------------- boucle ---------------- */

  function frame(now) {
    if (!state.running) return;
    const dt = Math.min(0.1, (now - state.lastFrame) / 1000);
    state.lastFrame = now;

    state.fpsAccum += dt;
    state.fpsFrames++;
    if (state.fpsAccum >= 0.5) {
      state.fps = Math.round(state.fpsFrames / state.fpsAccum);
      state.fpsAccum = 0;
      state.fpsFrames = 0;
    }

    // le monde ne se met à jour que lorsque l'écran de jeu est visible
    if (!isGameFocused()) {
      requestAnimationFrame(frame);
      return;
    }

    try {
      updateChunks(dt);
      state.engine.update(dt);
      render();
    } catch (error) {
      state.error = error;
      console.error("[Matchly] Erreur de boucle", error);
      state.running = false;
      return;
    }
    requestAnimationFrame(frame);
  }

  /** Charge et remaille les morceaux autour du joueur, avec un budget par image. */
  function updateChunks(dt) {
    const world = state.world;
    const engine = state.engine;
    const player = engine.player;
    const radius = RENDER_DISTANCE;
    const cx = Math.floor(player.x / 16), cz = Math.floor(player.z / 16);

    // déchargement des morceaux trop lointains
    for (const [key, chunk] of world.chunks) {
      if (Math.abs(chunk.cx - cx) > radius + 2 || Math.abs(chunk.cz - cz) > radius + 2) {
        world.removeChunk(chunk.cx, chunk.cz);
        state.renderer.removeChunk(chunk.cx, chunk.cz);
      }
    }

    // 1) remaillage des morceaux déjà générés mais modifiés
    let budget = MESH_BUDGET;
    for (const chunk of world.chunks.values()) {
      if (budget <= 0) break;
      if (!chunk.dirty) continue;
      chunk.dirty = false;
      const mesh = global.MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
      state.renderer.uploadChunk(chunk, mesh, world);
      budget--;
    }

    // 2) génération des morceaux manquants, du plus proche au plus lointain
    //    (on ne génère que ce que le budget permet : sinon le jeu saccade)
    if (budget > 0) {
      const candidates = [];
      world.forEachChunkInRadius(player.x, player.z, radius, (chunkX, chunkZ, item) => {
        if (!world.hasChunk(chunkX, chunkZ)) candidates.push(item);
      });
      for (const item of candidates) {
        if (budget <= 0) break;
        const chunk = world.getChunk(item.cx, item.cz);
        chunk.dirty = false;
        const mesh = global.MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
        state.renderer.uploadChunk(chunk, mesh, world);
        budget--;
      }
    }
  }

  function render() {
    const engine = state.engine;
    const player = engine.player;
    const eye = [player.x, player.y + global.MCEngine.PLAYER_EYE, player.z];
    state.renderer.setCamera(eye, player.yaw, player.pitch);
    state.renderer.render(state.world, player);

    // surbrillance du bloc visé
    const target = engine.raycast();
    state.highlight = target;
    const hint = $("#targetHint");
    if (hint) {
      if (target) {
        const name = global.MCWorld.BLOCKS[target.id]?.name || "?";
        hint.textContent = name;
        hint.style.opacity = "1";
      } else {
        hint.style.opacity = "0";
      }
    }
    const game = global.MATCHLY_APP_STATE;
    if (game) game.updateDebug({
      fps: state.fps,
      x: player.x, y: player.y, z: player.z,
      chunks: state.renderer.stats.chunks,
      triangles: state.renderer.stats.triangles,
    });
  }

  /* ---------------- entrées ---------------- */

  function bindInput(canvas) {
    const engine = state.engine;

    window.addEventListener("keydown", (event) => {
      if (!isGameFocused()) return;
      // F : basculer le mode vol
      if (event.code === "KeyF" && !event.repeat) {
        engine.player.flying = !engine.player.flying;
        engine.player.vy = 0;
        const hint = $("#targetHint");
        if (hint) {
          hint.textContent = engine.player.flying ? "Vol activé" : "Vol désactivé";
          hint.style.opacity = "1";
          setTimeout(() => { hint.style.opacity = "0"; }, 900);
        }
        return;
      }
      engine.setKey(event.code, true);
      if (event.code === "Space" || event.code.startsWith("Arrow")) event.preventDefault();
    });
    window.addEventListener("keyup", (event) => engine.setKey(event.code, false));
    window.addEventListener("blur", () => engine.keys.clear());

    // souris
    canvas.addEventListener("mousedown", (event) => {
      if (!isGameFocused()) return;
      if (event.button === 0) engine.mouse.left = true;
      if (event.button === 2) engine.mouse.right = true;
      if (!state.pointerLocked && !state.touchMode) requestPointerLock();
    });
    window.addEventListener("mouseup", (event) => {
      if (event.button === 0) engine.mouse.left = false;
      if (event.button === 2) engine.mouse.right = false;
    });
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());

    // la molette change l'emplacement sélectionné, même au-dessus du canvas
    const screen = $("#screen-game");
    if (screen) {
      screen.addEventListener("wheel", (event) => {
        if (!isGameFocused()) return;
        const app = global.MATCHLY_APP_STATE;
        if (!app) return;
        event.preventDefault();
        const next = (app.selected + (event.deltaY > 0 ? 1 : -1) + 9) % 9;
        app.setSelected(next);
      }, { passive: false });
    }

    // quitter la pause ou l'inventaire libère le pointeur
    document.addEventListener("matchly:overlay", (event) => {
      if (event.detail && event.detail.open) {
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        state.engine.keys.clear();
        state.engine.mouse.left = false;
        state.engine.mouse.right = false;
      }
    });

    document.addEventListener("pointerlockchange", () => {
      state.pointerLocked = document.pointerLockElement === canvas;
      const hint = $("#pointerHint");
      if (hint) hint.style.display = state.pointerLocked ? "none" : "flex";
    });

    document.addEventListener("mousemove", (event) => {
      if (!state.pointerLocked) return;
      engine.look(event.movementX || 0, event.movementY || 0);
    });

    bindTouch(canvas);
  }

  function isGameFocused() {
    const screen = $("#screen-game");
    if (!screen || !screen.classList.contains("active")) return false;
    if ($("#screen-inventory")?.classList.contains("active")) return false;
    if ($("#screen-pause")?.classList.contains("active")) return false;
    if ($("#screen-atelier")?.classList.contains("active")) return false;
    if ($("#screen-options")?.classList.contains("active")) return false;
    if ($("#screen-creator")?.classList.contains("active")) return false;
    return true;
  }

  /* ---------------- commandes tactiles ---------------- */

  function bindTouch(canvas) {
    const engine = state.engine;
    const touchState = { moveId: null, lookId: null, lookX: 0, lookY: 0 };
    const stick = $("#touchStick");
    const knob = $("#touchKnob");

    // détection du tactile (matchMedia n'existe pas partout)
    const isTouch = typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : ("ontouchstart" in window) || navigator.maxTouchPoints > 0;
    if (isTouch) {
      state.touchMode = true;
      document.body.classList.add("touch-mode");
    }

    const zone = $("#touchMoveZone");
    if (zone) {
      zone.addEventListener("touchstart", (event) => {
        const touch = event.changedTouches[0];
        touchState.moveId = touch.identifier;
        touchState.originX = touch.clientX;
        touchState.originY = touch.clientY;
        updateStick(touch.clientX, touch.clientY);
      }, { passive: true });

      zone.addEventListener("touchmove", (event) => {
        for (const touch of event.changedTouches) {
          if (touch.identifier !== touchState.moveId) continue;
          updateStick(touch.clientX, touch.clientY);
        }
      }, { passive: true });

      const endMove = (event) => {
        for (const touch of event.changedTouches) {
          if (touch.identifier !== touchState.moveId) continue;
          touchState.moveId = null;
          engine.setKey("KeyW", false);
          engine.setKey("KeyA", false);
          engine.setKey("KeyS", false);
          engine.setKey("KeyD", false);
          if (knob) knob.style.transform = "translate(0px, 0px)";
        }
      };
      zone.addEventListener("touchend", endMove, { passive: true });
      zone.addEventListener("touchcancel", endMove, { passive: true });
    }

    function updateStick(x, y) {
      if (touchState.originX === undefined) return;
      const dx = x - touchState.originX;
      const dy = y - touchState.originY;
      const radius = 52;
      const clampedX = Math.max(-radius, Math.min(radius, dx));
      const clampedY = Math.max(-radius, Math.min(radius, dy));
      if (knob) knob.style.transform = `translate(${clampedX}px, ${clampedY}px)`;
      engine.setKey("KeyW", clampedY < -12);
      engine.setKey("KeyS", clampedY > 12);
      engine.setKey("KeyA", clampedX < -12);
      engine.setKey("KeyD", clampedX > 12);
    }

    // regard : glissement sur la partie droite de l'écran
    const lookZone = $("#touchLookZone");
    if (lookZone) {
      lookZone.addEventListener("touchstart", (event) => {
        const touch = event.changedTouches[0];
        touchState.lookId = touch.identifier;
        touchState.lookX = touch.clientX;
        touchState.lookY = touch.clientY;
      }, { passive: true });

      lookZone.addEventListener("touchmove", (event) => {
        for (const touch of event.changedTouches) {
          if (touch.identifier !== touchState.lookId) continue;
          const dx = touch.clientX - touchState.lookX;
          const dy = touch.clientY - touchState.lookY;
          touchState.lookX = touch.clientX;
          touchState.lookY = touch.clientY;
          engine.look(dx * 1.6, dy * 1.6);
        }
      }, { passive: true });

      lookZone.addEventListener("touchend", (event) => {
        for (const touch of event.changedTouches) {
          if (touch.identifier === touchState.lookId) touchState.lookId = null;
        }
      }, { passive: true });
    }

    // boutons d'action
    const bindHold = (selector, on, off) => {
      const button = $(selector);
      if (!button) return;
      button.addEventListener("touchstart", (event) => {
        event.preventDefault();
        on();
      }, { passive: false });
      const release = (event) => { event.preventDefault(); off(); };
      button.addEventListener("touchend", release, { passive: false });
      button.addEventListener("touchcancel", release, { passive: false });
    };

    bindHold("#touchJump", () => engine.setKey("Space", true), () => engine.setKey("Space", false));
    bindHold("#touchMine", () => { engine.mouse.left = true; }, () => { engine.mouse.left = false; });
    bindHold("#touchPlace", () => { engine.mouse.right = true; }, () => { engine.mouse.right = false; });
    bindHold("#touchSprint", () => { engine.player.sprinting = true; }, () => { engine.player.sprinting = false; });

    const flyButton = $("#touchFly");
    if (flyButton) {
      flyButton.addEventListener("touchstart", (event) => {
        event.preventDefault();
        engine.player.flying = !engine.player.flying;
        engine.player.vy = 0;
        flyButton.classList.toggle("active", engine.player.flying);
      }, { passive: false });
    }
  }

  /* ---------------- API publique ---------------- */

  global.MATCHLY_PLAY = {
    init,
    state,
    toggleFly() {
      if (!state.engine) return;
      state.engine.player.flying = !state.engine.player.flying;
      state.engine.player.vy = 0;
    },
    stop() { state.running = false; },
    restart() { state.running = true; state.lastFrame = performance.now(); requestAnimationFrame(frame); },
  };
})(typeof window !== "undefined" ? window : globalThis);
