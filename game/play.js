/* ============================================================
   MATCHLY — Boucle de jeu (monde + caméra + entrées + rendu)
   ------------------------------------------------------------
   Relie world.js, engine.js, renderer.js, sky.js, particles.js
   et l'interface (game.js).

   Mode exploration : on marche, on court, on saute, on vole, on
   casse des blocs. Pas de construction pour l'instant.
   ============================================================ */
(function (global) {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const CHUNK_SIZE = 16;
  const MESH_TIME_BUDGET = 6;     // ms de génération/maillage par image
  const MESH_MIN_CHUNKS = 1;      // au moins un morceau par image (évite les blocages)
  const MESH_MAX_CHUNKS = 3;      // et jamais plus de trois : pas de saccade

  const state = {
    world: null,
    engine: null,
    renderer: null,
    sky: null,
    particles: null,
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
    quality: "high",
    renderDistance: 6,
    autoQuality: true,
    uiHidden: false,
    lastHudUpdate: 0,
  };

  global.MATCHLY_GAME = state;

  /* ---------------- graine du monde ---------------- */

  /** Lit la graine imposée dans l'URL (?seed=1234) ou dans la variable globale. */
  function readSeed() {
    try {
      if (global.MATCHLY_SEED !== undefined && global.MATCHLY_SEED !== null) {
        return (Number(global.MATCHLY_SEED) >>> 0);
      }
      if (global.location && global.location.search) {
        const value = new URLSearchParams(global.location.search).get("seed");
        if (value !== null && value !== "" && !Number.isNaN(Number(value))) {
          return (Number(value) >>> 0);
        }
      }
    } catch (error) {
      /* pas d'URL exploitable : on garde une graine aléatoire */
    }
    return null;
  }

  /* ---------------- qualité ---------------- */

  /** Détecte un téléphone / tablette pour choisir un profil de départ. */
  function detectQuality() {
    const touch = typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : ("ontouchstart" in window) || navigator.maxTouchPoints > 0;
    const cores = navigator.hardwareConcurrency || 4;
    const memory = navigator.deviceMemory || 4;
    if (touch && (cores <= 4 || memory <= 3)) return "low";
    if (touch || cores <= 4 || memory <= 4) return "medium";
    return "high";
  }

  /* ---------------- amorçage ---------------- */

  /** Met à jour la barre de chargement. */
  function setLoading(progress, note) {
    const fill = $("#loadingFill");
    const label = $("#loadingNote");
    if (fill) fill.style.width = Math.round(Math.max(0, Math.min(1, progress)) * 100) + "%";
    if (label && note) label.textContent = note;
  }

  /** Description du pilote, sans supposer que l'extension de diagnostic existe. */
  function webglDescription(gl) {
    if (!gl) return "";
    try {
      const debug = gl.getExtension("WEBGL_debug_renderer_info");
      const vendor = debug
        ? gl.getParameter(debug.UNMASKED_VENDOR_WEBGL)
        : gl.getParameter(gl.VENDOR);
      const renderer = debug
        ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
        : gl.getParameter(gl.RENDERER);
      return `Pilote WebGL : ${vendor || "fabricant inconnu"} / ${renderer || "rendu inconnu"}`;
    } catch (error) {
      return "Pilote WebGL : informations indisponibles";
    }
  }

  /**
   * Affiche une erreur réelle au lieu de transformer toute exception en
   * « WebGL indisponible ». Le journal du pilote reste visible pour
   * permettre un diagnostic sans deviner la cause.
   */
  function showFatalError(error, title) {
    const fallback = $("#glFallback");
    const loading = $("#loadingOverlay");
    if (loading) loading.classList.remove("active");
    if (!fallback) return;

    const code = error && error.code;
    const defaultTitles = {
      WEBGL_UNAVAILABLE: "WebGL indisponible",
      SHADER_COMPILATION_FAILED: "Compilation du shader impossible",
      PROGRAM_LINK_FAILED: "Lien du programme WebGL impossible",
    };
    const defaultMessages = {
      WEBGL_UNAVAILABLE: "Aucun contexte WebGL n’a pu être créé. Activez l’accélération graphique ou essayez un autre navigateur.",
      SHADER_COMPILATION_FAILED: "Le monde 3D n’a pas démarré : un shader a été refusé par le pilote.",
      PROGRAM_LINK_FAILED: "Le monde 3D n’a pas démarré : le programme WebGL n’a pas pu être lié.",
    };

    const titleElement = $("#glFallbackTitle");
    const messageElement = $("#glFallbackMessage");
    const detailElement = $("#glFallbackDetail");
    if (titleElement) titleElement.textContent = title || defaultTitles[code] || "Impossible de démarrer le monde 3D";
    if (messageElement) {
      messageElement.textContent = defaultMessages[code]
        || "Une erreur d’initialisation a empêché le monde 3D de démarrer. Le détail technique est affiché ci-dessous.";
    }

    if (detailElement) {
      const lines = [];
      if (code) lines.push("Code : " + code);
      if (error && error.shaderType) lines.push("Shader : " + error.shaderType);
      lines.push(error && error.message ? error.message : String(error));
      const description = webglDescription(error && error.webgl)
        || webglDescription(state.renderer && state.renderer.gl);
      if (description) lines.push(description);
      detailElement.textContent = lines.join("\n");
    }
    fallback.style.display = "flex";
  }

  async function init(canvas) {
    if (state.renderer) return state;
    const overlay = $("#loadingOverlay");
    if (overlay) overlay.classList.add("active");
    try {
      setLoading(0.05, "Initialisation du moteur");
      // la graine peut être imposée (?seed=1234) : utile pour retrouver
      // un monde précis, et pour les tests automatiques
      const requested = readSeed();
      const seed = requested === null ? (Math.random() * 0xffffffff) >>> 0 : requested;
      state.quality = detectQuality();
      state.world = new global.MCWorld.World(seed);
      state.engine = new global.MCEngine.GameEngine(state.world, {
        onEvent: handleEngineEvent,
      });
      state.sky = new global.MCSky.Sky(0.30);
      state.particles = new global.MCParticles.Particles();

      const preset = global.MCRenderer.QUALITY_PRESETS[state.quality];
      state.renderDistance = preset.renderDistance;

      state.renderer = new global.MCRenderer.Renderer(canvas, {
        fov: 72,
        quality: state.quality,
        renderDistance: preset.renderDistance,
      });
      state.renderer.sky = state.sky;

      // atlas de textures
      setLoading(0.2, "Textures du monde");
      const atlasCanvas = document.createElement("canvas");
      const cells = await global.MCRenderer.buildAtlas(atlasCanvas, global.MC.textures);
      state.renderer.setAtlas(atlasCanvas, cells);
      state.atlasCells = cells;

      // texture des fissures de destruction
      setLoading(0.45, "Fissures de destruction");
      const crackCanvas = await global.MCRenderer.buildCrackTexture(global.MC.textures);
      state.renderer.setCrackTexture(crackCanvas);

      // nuages et étoiles
      setLoading(0.6, "Ciel et nuages");
      state.renderer.setCloudTexture(global.MCSky.buildCloudTexture(256));
      state.renderer.setStarTexture(global.MCSky.buildStarTexture(256));

      // position de départ : on cherche de la terre ferme
      const spawn = state.engine.findSpawn();
      state.engine.teleportToSurface(spawn.x, spawn.z);
      state.spawn = spawn;

      const gameScreen = $("#screen-game");
      if (gameScreen) gameScreen.classList.add("exploration");

      bindInput(canvas);
      setLoading(0.8, "Relief et biomes");
      state.loadingDone = false;
      state.running = true;
      state.lastFrame = performance.now();
      requestAnimationFrame(frame);
      if (overlay) {
        setLoading(0.85, "Relief et biomes");
      }
      return state;
    } catch (error) {
      state.error = error;
      state.running = false;
      console.error("[Matchly] Initialisation impossible", error);
      showFatalError(error);
      throw error;
    }
  }

  /* ---------------- événements du moteur ---------------- */

  function handleEngineEvent(type, payload) {
    const game = global.MATCHLY_APP_STATE;
    switch (type) {
      case "break":
        spawnBreakParticles(payload);
        if (game) {
          if (game.onBlockBroken) game.onBlockBroken(payload);
          game.playSound("break");
        }
        break;
      case "mining":
        if (game) game.setMiningProgress(payload ? payload.progress : 0);
        break;
      case "jump":
        if (game) game.playSound("jump");
        break;
      case "land":
        if (game) game.playSound("land");
        break;
      case "fly":
        updateFlyButton();
        break;
      default:
        break;
    }
  }

  /** Débris projetés au moment où un bloc cède. */
  function spawnBreakParticles(payload) {
    if (!state.particles || !state.renderer) return;
    const faceId = payload.normal
      ? (payload.normal.y > 0 ? 0 : payload.normal.y < 0 ? 1 : 2)
      : 0;
    const color = state.renderer.colorForBlock(payload.id, faceId);
    const scale = state.renderer.preset.particles || 1;
    state.particles.burst(
      payload.x + 0.5, payload.y + 0.5, payload.z + 0.5,
      color, Math.round(16 * scale), 1,
    );
  }

  /* ---------------- boucle ---------------- */

  function frame(now) {
    if (!state.running) return;
    const dt = Math.min(0.1, Math.max(0.0005, (now - state.lastFrame) / 1000));
    state.lastFrame = now;

    state.fpsAccum += dt;
    state.fpsFrames++;
    if (state.fpsAccum >= 0.5) {
      state.fps = Math.round(state.fpsFrames / state.fpsAccum);
      state.fpsAccum = 0;
      state.fpsFrames = 0;
      adaptQuality();
    }

    // le monde ne se met à jour que lorsque l'écran de jeu est visible
    if (!isGameFocused()) {
      requestAnimationFrame(frame);
      return;
    }

    try {
      state.sky.update(dt);
      updateChunks(dt);
      state.engine.update(dt);
      state.particles.update(dt, (x, y, z) => state.engine.isSolid(x, y, z));
      render(dt);
      updateHud(now);
      updateLoadingProgress();
    } catch (error) {
      state.error = error;
      console.error("[Matchly] Erreur de boucle", error);
      state.running = false;
      showFatalError(error, "Erreur pendant le rendu 3D");
      return;
    }
    requestAnimationFrame(frame);
  }

  /**
   * Ajuste la résolution interne pour garder une image fluide.
   * Sur un téléphone, baisser la résolution est le levier le plus
   * efficace : la géométrie ne change pas, seul le nombre de pixels.
   */
  function adaptQuality() {
    if (!state.autoQuality || !state.renderer) return;
    const renderer = state.renderer;
    if (state.fps > 0 && state.fps < 28) {
      const scale = Math.max(0.6, renderer.resolutionScale - 0.1);
      if (scale !== renderer.resolutionScale) renderer.setResolutionScale(scale);
    } else if (state.fps >= 52) {
      const scale = Math.min(1, renderer.resolutionScale + 0.05);
      if (scale !== renderer.resolutionScale) renderer.setResolutionScale(scale);
    }
  }

  /**
   * Charge et remaille les morceaux autour du joueur.
   *
   * Le budget est exprimé en millisecondes et non en nombre de
   * morceaux : sur un téléphone lent, générer trois morceaux peut
   * prendre 60 ms et faire saccader l'image. On travaille donc tant
   * qu'on reste sous le budget, et au moins un morceau par image
   * pour ne jamais rester bloqué.
   */
  function updateChunks(dt) {
    const world = state.world;
    const engine = state.engine;
    const player = engine.player;
    const radius = state.renderDistance;
    const cx = Math.floor(player.x / CHUNK_SIZE), cz = Math.floor(player.z / CHUNK_SIZE);

    // déchargement des morceaux trop lointains
    for (const [key, chunk] of world.chunks) {
      if (Math.abs(chunk.cx - cx) > radius + 2 || Math.abs(chunk.cz - cz) > radius + 2) {
        world.removeChunk(chunk.cx, chunk.cz);
        state.renderer.removeChunk(chunk.cx, chunk.cz);
      }
    }

    const started = performance.now();
    let done = 0;
    const overBudget = () => done >= MESH_MAX_CHUNKS ||
      (done >= MESH_MIN_CHUNKS && performance.now() - started > MESH_TIME_BUDGET);

    // 1) remaillage des morceaux déjà générés mais modifiés
    for (const chunk of world.chunks.values()) {
      if (overBudget()) break;
      if (!chunk.dirty) continue;
      chunk.dirty = false;
      const mesh = global.MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
      state.renderer.uploadChunk(chunk, mesh);
      done++;
    }

    // 2) génération des morceaux manquants, du plus proche au plus lointain
    if (!overBudget()) {
      const candidates = [];
      world.forEachChunkInRadius(player.x, player.z, radius, (chunkX, chunkZ, item) => {
        if (!world.hasChunk(chunkX, chunkZ)) candidates.push(item);
      });
      for (const item of candidates) {
        if (overBudget()) break;
        const chunk = world.getChunk(item.cx, item.cz);
        chunk.dirty = false;
        const mesh = global.MCMesher.buildChunkMesh(chunk, (x, y, z) => world.blockAt(x, y, z));
        state.renderer.uploadChunk(chunk, mesh);
        done++;
      }
    }
    state.chunkWork = done;
  }

  /**
   * Met à jour la barre de chargement tant que les premiers morceaux
   * ne sont pas tous là : on ne laisse pas le joueur devant un décor
   * vide en attendant que le monde entier soit généré.
   */
  function updateLoadingProgress() {
    const overlay = $("#loadingOverlay");
    if (!overlay || state.loadingDone || !overlay.classList.contains("active")) return;
    const world = state.world;
    const player = state.engine.player;
    const cx = Math.floor(player.x / CHUNK_SIZE), cz = Math.floor(player.z / CHUNK_SIZE);
    const inner = 2;
    let loaded = 0, needed = 0;
    for (let dz = -inner; dz <= inner; dz++) {
      for (let dx = -inner; dx <= inner; dx++) {
        needed++;
        if (world.hasChunk(cx + dx, cz + dz)) loaded++;
      }
    }
    const ratio = loaded / needed;
    setLoading(0.8 + ratio * 0.2, "Relief et biomes");
    if (ratio >= 0.85) {
      state.loadingDone = true;
      setLoading(1, "Prêt");
      setTimeout(() => overlay.classList.remove("active"), 180);
    }
  }

  function render(dt) {
    const engine = state.engine;
    const player = engine.player;
    const eye = [player.x, player.y + global.MCEngine.PLAYER_EYE, player.z];

    // le champ de vision s'élargit légèrement quand on court
    const targetFov = (player.sprinting ? 78 : 72) * Math.PI / 180;
    const renderer = state.renderer;
    renderer.fov += (targetFov - renderer.fov) * Math.min(1, dt * 8);

    renderer.setCamera(eye, player.yaw, player.pitch);
    const target = engine.target || engine.raycast();
    state.highlight = target;
    renderer.render(state.world, player, {
      target,
      miningProgress: engine.mining ? engine.mining.progress : 0,
      particles: state.particles,
      dt,
    });

    // nom du bloc visé
    const hint = $("#targetHint");
    if (hint) {
      if (target) {
        const block = global.MCWorld.BLOCKS[target.id];
        hint.textContent = block ? block.name : "";
        hint.style.opacity = "1";
      } else {
        hint.style.opacity = "0";
      }
    }
  }

  /** HUD d'exploration : biome, position, heure, image. */
  function updateHud(now) {
    if (now - state.lastHudUpdate < 120) return;
    state.lastHudUpdate = now;
    const player = state.engine.player;
    const renderer = state.renderer;

    const info = $("#exploreInfo");
    if (info) {
      const terrain = global.MCWorld.terrainAt(Math.floor(player.x), Math.floor(player.z), state.world.seed);
      const biome = terrain.biome ? terrain.biome.name : "—";
      const altitude = Math.floor(player.y);
      info.innerHTML =
        "<b>" + biome + "</b><br>" +
        "x " + Math.floor(player.x) + " · y " + altitude + " · z " + Math.floor(player.z) + "<br>" +
        "altitude du sol " + terrain.height + " m";
    }

    const stats = $("#exploreStats");
    if (stats) {
      const preset = global.MCRenderer.QUALITY_PRESETS[state.quality];
      stats.innerHTML =
        state.fps + " fps · " + renderer.stats.chunks + " morceaux<br>" +
        Math.round(renderer.stats.triangles / 1000) + "k triangles · " +
        (state.sky ? state.sky.timeLabel : "") + "<br>" +
        preset.name + " · distance " + state.renderDistance +
        (player.flying ? " · <b>vol</b>" : "");
    }

    const game = global.MATCHLY_APP_STATE;
    if (game) {
      game.updateDebug({
        fps: state.fps,
        x: player.x, y: player.y, z: player.z,
        chunks: renderer.stats.chunks,
        triangles: renderer.stats.triangles,
      });
    }
  }

  /* ---------------- entrées ---------------- */

  function bindInput(canvas) {
    const engine = state.engine;

    window.addEventListener("keydown", (event) => {
      if (!isGameFocused()) return;
      // F : basculer le mode vol
      if (event.code === "KeyF" && !event.repeat) {
        engine.toggleFly();
        showHint(engine.player.flying ? "Vol activé" : "Vol désactivé");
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
      if (!state.pointerLocked && !state.touchMode && document.requestPointerLock) {
        document.requestPointerLock();
      }
    });
    window.addEventListener("mouseup", (event) => {
      if (event.button === 0) engine.mouse.left = false;
    });
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());

    // quitter la pause ou l'inventaire libère le pointeur
    document.addEventListener("matchly:overlay", (event) => {
      if (event.detail && event.detail.open) {
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        state.engine.keys.clear();
        state.engine.mouse.left = false;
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

    // boutons d'interface
    const hideButton = $("#btnHideUi");
    if (hideButton) {
      hideButton.addEventListener("click", (event) => {
        event.stopPropagation();
        state.uiHidden = !state.uiHidden;
        const screen = $("#screen-game");
        if (screen) screen.classList.toggle("ui-hidden", state.uiHidden);
        hideButton.classList.toggle("active", state.uiHidden);
      });
    }

    bindTouch(canvas);
  }

  function showHint(text) {
    const hint = $("#targetHint");
    if (!hint) return;
    hint.textContent = text;
    hint.style.opacity = "1";
    setTimeout(() => { hint.style.opacity = "0"; }, 900);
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

  function updateFlyButton() {
    const button = $("#touchFly");
    const flying = state.engine && state.engine.player.flying;
    if (button) button.classList.toggle("active", !!flying);
    // en vol, le bouton du haut sert à monter : on le signale
    const controls = $("#touchControls");
    if (controls) controls.classList.toggle("flying", !!flying);
    const jump = $("#touchJump");
    if (jump) jump.textContent = flying ? "▲" : "▲";
  }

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

    /* ---- joystick virtuel (dynamique : il apparaît sous le doigt) ---- */
    const zone = $("#touchMoveZone");
    if (zone) {
      const radius = 54;

      const placeStick = (x, y) => {
        if (!stick) return;
        const rect = zone.getBoundingClientRect();
        stick.style.left = (x - rect.left - 52) + "px";
        stick.style.top = (y - rect.top - 52) + "px";
        stick.style.opacity = "1";
      };

      const resetStick = () => {
        touchState.moveId = null;
        engine.setMove(0, 0);
        if (knob) knob.style.transform = "translate(0px, 0px)";
        if (stick) {
          stick.style.left = "";
          stick.style.top = "";
          stick.style.opacity = "";
        }
      };

      zone.addEventListener("touchstart", (event) => {
        const touch = event.changedTouches[0];
        if (touchState.moveId !== null) return;
        touchState.moveId = touch.identifier;
        touchState.originX = touch.clientX;
        touchState.originY = touch.clientY;
        placeStick(touch.clientX, touch.clientY);
        event.preventDefault();
      }, { passive: false });

      zone.addEventListener("touchmove", (event) => {
        for (const touch of event.changedTouches) {
          if (touch.identifier !== touchState.moveId) continue;
          const dx = touch.clientX - touchState.originX;
          const dy = touch.clientY - touchState.originY;
          const clampedX = Math.max(-radius, Math.min(radius, dx));
          const clampedY = Math.max(-radius, Math.min(radius, dy));
          if (knob) knob.style.transform = `translate(${clampedX}px, ${clampedY}px)`;
          // commande analogique : deadzone de 12 %
          const dead = radius * 0.16;
          const length = Math.hypot(clampedX, clampedY);
          const factor = length < dead ? 0 : Math.min(1, (length - dead) / (radius - dead));
          const angle = Math.atan2(clampedY, clampedX);
          engine.setMove(
            -Math.sin(angle) * factor,     // avant / arrière
            Math.cos(angle) * factor,     // latéral
          );
        }
        event.preventDefault();
      }, { passive: false });

      const endMove = (event) => {
        for (const touch of event.changedTouches) {
          if (touch.identifier !== touchState.moveId) continue;
          resetStick();
        }
      };
      zone.addEventListener("touchend", endMove, { passive: true });
      zone.addEventListener("touchcancel", endMove, { passive: true });
    }

    /* ---- regard : glissement sur la partie droite ---- */
    const lookZone = $("#touchLookZone");
    if (lookZone) {
      lookZone.addEventListener("touchstart", (event) => {
        const touch = event.changedTouches[0];
        if (touchState.lookId !== null) return;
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
          engine.look(dx * 1.35, dy * 1.35);
        }
      }, { passive: true });

      const endLook = (event) => {
        for (const touch of event.changedTouches) {
          if (touch.identifier === touchState.lookId) touchState.lookId = null;
        }
      };
      lookZone.addEventListener("touchend", endLook, { passive: true });
      lookZone.addEventListener("touchcancel", endLook, { passive: true });
    }

    /* ---- boutons d'action ---- */
    const bindHold = (selector, on, off) => {
      const button = $(selector);
      if (!button) return;
      button.addEventListener("touchstart", (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (on) on();
      }, { passive: false });
      const release = (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (off) off();
      };
      button.addEventListener("touchend", release, { passive: false });
      button.addEventListener("touchcancel", release, { passive: false });
    };

    bindHold("#touchJump",
      () => engine.setKey("Space", true),
      () => engine.setKey("Space", false));

    bindHold("#touchFlyDown",
      () => engine.setKey("ControlLeft", true),
      () => engine.setKey("ControlLeft", false));

    bindHold("#touchMine",
      () => { engine.mouse.left = true; },
      () => { engine.mouse.left = false; });

    bindHold("#touchSprint",
      () => { engine.player.sprinting = true; button_state("#touchSprint", true); },
      () => { engine.player.sprinting = false; button_state("#touchSprint", false); });

    const flyButton = $("#touchFly");
    if (flyButton) {
      flyButton.addEventListener("touchstart", (event) => {
        event.preventDefault();
        event.stopPropagation();
        engine.toggleFly();
        showHint(engine.player.flying ? "Vol activé" : "Vol désactivé");
      }, { passive: false });
    }
  }

  function button_state(selector, on) {
    const button = $(selector);
    if (button) button.classList.toggle("active", on);
  }

  /* ---------------- API publique ---------------- */

  global.MATCHLY_PLAY = {
    init,
    state,
    /** Change le niveau de qualité graphique. */
    setQuality(name) {
      if (!global.MCRenderer.QUALITY_PRESETS[name]) return;
      state.quality = name;
      if (state.renderer) {
        state.renderer.setQuality(name);
        state.renderDistance = state.renderer.renderDistance;
      }
    },
    /** Change la distance d'affichage (en morceaux). */
    setRenderDistance(distance) {
      state.renderDistance = Math.max(2, Math.min(10, distance | 0));
      if (state.renderer) state.renderer.setRenderDistance(state.renderDistance);
    },
    setAutoQuality(enabled) {
      state.autoQuality = !!enabled;
      if (!enabled && state.renderer) state.renderer.setResolutionScale(1);
    },
    toggleFly() {
      if (!state.engine) return false;
      return state.engine.toggleFly();
    },
    stop() { state.running = false; },
    restart() { state.running = true; state.lastFrame = performance.now(); requestAnimationFrame(frame); },
  };
})(typeof window !== "undefined" ? window : globalThis);
