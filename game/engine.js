/* ============================================================
   MATCHLY — Moteur de jeu (physique, contrôles, boucle)
   ------------------------------------------------------------
   Indépendant du rendu : on peut le piloter en Node pour les tests.
   ============================================================ */
(function (global) {
  "use strict";

  const GRAVITY = 26;
  const TERMINAL_VELOCITY = 55;
  const JUMP_SPEED = 8.4;
  const WALK_SPEED = 4.6;
  const SPRINT_SPEED = 7.2;
  const FLY_SPEED = 12;
  const PLAYER_WIDTH = 0.6;
  const PLAYER_HEIGHT = 1.8;
  const PLAYER_EYE = 1.62;
  const REACH = 5.5;
  const SWIM_SPEED = 3.2;

  function GameEngine(world, options) {
    const opts = options || {};
    this.world = world;
    this.player = {
      x: 0.5, y: 40, z: 0.5,
      vx: 0, vy: 0, vz: 0,
      yaw: 0, pitch: 0,
      onGround: false,
      inWater: false,
      flying: !!opts.flying,
      sprinting: false,
    };
    this.keys = new Set();
    this.mouse = { left: false, right: false };
    this.move = { forward: 0, strafe: 0 };   // commande analogique (joystick)
    this.sensitivity = 0.0026;             // radians par pixel
    this.selectedSlot = 0;
    this.mining = null;        // { x, y, z, progress }
    this.target = null;        // bloc vise au dernier calcul
    this.events = [];
    this.time = 0;
    this.onEvent = opts.onEvent || (() => {});
  }

  GameEngine.prototype.emit = function (type, payload) {
    this.events.push({ type, payload });
    this.onEvent(type, payload);
  };

  GameEngine.prototype.blockAt = function (x, y, z) {
    return this.world.blockAt(Math.floor(x), Math.floor(y), Math.floor(z));
  };

  GameEngine.prototype.isSolid = function (x, y, z) {
    const block = global.MCWorld.BLOCKS[this.blockAt(x, y, z)];
    return !!(block && block.solid);
  };

  GameEngine.prototype.isLiquid = function (x, y, z) {
    const block = global.MCWorld.BLOCKS[this.blockAt(x, y, z)];
    return !!(block && block.liquid);
  };

  /* ---------------- entrées ---------------- */

  /** Commande analogique (joystick tactile) : avant/arrière et latéral. */
  GameEngine.prototype.setMove = function (forward, strafe) {
    this.move.forward = Math.max(-1, Math.min(1, forward || 0));
    this.move.strafe = Math.max(-1, Math.min(1, strafe || 0));
  };

  GameEngine.prototype.setKey = function (code, down) {
    if (down) this.keys.add(code); else this.keys.delete(code);
  };

  GameEngine.prototype.look = function (dx, dy, sensitivity) {
    const s = (sensitivity || this.sensitivity || 0.0022);
    this.player.yaw -= dx * s;
    this.player.pitch -= dy * s;
    const limit = Math.PI / 2 - 0.001;
    this.player.pitch = Math.max(-limit, Math.min(limit, this.player.pitch));
    this.player.yaw = ((this.player.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  };

  /* ---------------- collision ---------------- */

  /** Déplace le joueur en résolvant les collisions axe par axe. */
  GameEngine.prototype.moveAxis = function (axis, delta) {
    if (delta === 0) return false;
    const p = this.player;
    const half = PLAYER_WIDTH / 2;
    const before = axis === "x" ? p.x : axis === "y" ? p.y : p.z;

    if (axis === "y") {
      p.y += delta;
      const feetBlock = Math.floor(p.y);
      const headBlock = Math.floor(p.y + PLAYER_HEIGHT - 1e-4);
      const x0 = Math.floor(p.x - half), x1 = Math.floor(p.x + half);
      const z0 = Math.floor(p.z - half), z1 = Math.floor(p.z + half);

      // la tête a heurté un bloc : on place le joueur juste en dessous
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          if (this.isSolid(x, headBlock, z)) {
            p.y = headBlock - PLAYER_HEIGHT - 1e-3;
            p.vy = 0;
            return true;
          }
        }
      }
      // les pieds ont heurté le sol : on pose le joueur sur le bloc
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          if (this.isSolid(x, feetBlock, z)) {
            p.y = feetBlock + 1 + 1e-3;
            p.vy = 0;
            if (delta < 0) p.onGround = true;
            return true;
          }
        }
      }
      return false;
    }

    p[axis] += delta;
    const x0 = Math.floor(p.x - half), x1 = Math.floor(p.x + half);
    const y0 = Math.floor(p.y), y1 = Math.floor(p.y + PLAYER_HEIGHT - 0.001);
    const z0 = Math.floor(p.z - half), z1 = Math.floor(p.z + half);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        if (this.isSolid(x0, y, z) || this.isSolid(x1, y, z)) {
          p[axis] = before;
          if (axis === "x") p.vx = 0; else p.vz = 0;
          return true;
        }
      }
    }
    return false;
  };

  /* ---------------- boucle ---------------- */

  GameEngine.prototype.update = function (dt) {
    const p = this.player;
    dt = Math.min(dt, 0.1);           // évite les sauts de simulation
    this.time += dt;

    const head = this.blockAt(p.x, p.y + PLAYER_EYE, p.z);
    const feet = this.blockAt(p.x, p.y + 0.2, p.z);
    const wasInWater = p.inWater;
    p.inWater = global.MCWorld.BLOCKS[head]?.liquid || global.MCWorld.BLOCKS[feet]?.liquid;

    // orientation
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    let forward = 0, strafe = 0;
    // AZERTY : Z/Q montent et descendent, W/A latéralisent vers la droite
    const has = (...codes) => codes.some((code) => this.keys.has(code));
    // le joystick tactile donne une commande analogique, le clavier
    // s'ajoute simplement par-dessus
    forward += this.move.forward;
    strafe += this.move.strafe;
    if (has("KeyW", "KeyZ", "ArrowUp")) forward += 1;
    if (has("KeyS", "ArrowDown")) forward -= 1;
    if (has("KeyA", "KeyQ", "ArrowLeft")) strafe -= 1;
    if (has("KeyD", "ArrowRight")) strafe += 1;
    const magnitude = Math.hypot(forward, strafe);
    if (magnitude > 1) { forward /= magnitude; strafe /= magnitude; }

    p.sprinting = this.keys.has("ShiftLeft") || this.keys.has("ShiftRight");

    let speed = p.flying ? FLY_SPEED * (p.sprinting ? 1.7 : 1) : p.sprinting ? SPRINT_SPEED : WALK_SPEED;
    if (p.inWater && !p.flying) speed = SWIM_SPEED;

    // repère caméra : « droite » = croix(avant, haut) → (-cos, 0, sin)
    const wishX = (sin * forward - cos * strafe) * speed;
    const wishZ = (cos * forward + sin * strafe) * speed;

    // accélération douce
    const accel = p.onGround ? 18 : 6;
    p.vx += (wishX - p.vx) * Math.min(1, accel * dt);
    p.vz += (wishZ - p.vz) * Math.min(1, accel * dt);

    if (p.flying) {
      let vertical = 0;
      if (this.keys.has("Space")) vertical += 1;
      if (this.keys.has("ControlLeft") || this.keys.has("ShiftLeft") || this.keys.has("ShiftRight")) vertical -= 1;
      p.vy += (vertical * FLY_SPEED - p.vy) * Math.min(1, 12 * dt);
      p.onGround = false;
    } else if (p.inWater) {
      p.vy -= GRAVITY * 0.28 * dt;
      if (this.keys.has("Space")) p.vy = Math.min(p.vy + 22 * dt, 4.2);
      p.vy = Math.max(p.vy, -3.5);
    } else {
      p.vy -= GRAVITY * dt;
      if (p.vy < -TERMINAL_VELOCITY) p.vy = -TERMINAL_VELOCITY;
      if (this.keys.has("Space") && p.onGround) {
        p.vy = JUMP_SPEED;
        p.onGround = false;
        this.emit("jump");
      }
    }

    const wasOnGround = p.onGround;
    p.onGround = false;

    this.moveAxis("y", p.vy * dt);
    this.moveAxis("x", p.vx * dt);
    this.moveAxis("z", p.vz * dt);

    if (!wasOnGround && p.onGround) this.emit("land");

    // chute dans le vide : on téléporte à la surface
    if (p.y < -12) {
      const surface = this.world.surfaceY(Math.floor(p.x), Math.floor(p.z));
      p.y = surface + 2.2;
      p.vy = 0;
      this.emit("respawn");
    }

    // eau : entrée/sortie
    if (p.inWater !== wasInWater) this.emit(p.inWater ? "enterWater" : "leaveWater");

    this.updateInteraction(dt);
  };

  /* ---------------- minage / placement ---------------- */

  /** Rayon de sélection depuis l'œil du joueur (DDA). */
  GameEngine.prototype.raycast = function () {
    const p = this.player;
    const dirX = Math.sin(p.yaw) * Math.cos(p.pitch);
    const dirY = Math.sin(p.pitch);
    const dirZ = Math.cos(p.yaw) * Math.cos(p.pitch);
    let x = p.x, y = p.y + PLAYER_EYE, z = p.z;

    let bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z);
    const stepX = dirX > 0 ? 1 : -1;
    const stepY = dirY > 0 ? 1 : -1;
    const stepZ = dirZ > 0 ? 1 : -1;
    // un axe nul ne doit jamais être parcouru (sinon le rayon « dévie »)
    const deltaX = dirX !== 0 ? Math.abs(1 / dirX) : Infinity;
    const deltaY = dirY !== 0 ? Math.abs(1 / dirY) : Infinity;
    const deltaZ = dirZ !== 0 ? Math.abs(1 / dirZ) : Infinity;

    let maxX = dirX === 0 ? Infinity
      : dirX > 0 ? (bx + 1 - x) * deltaX : (x - bx) * deltaX;
    let maxY = dirY === 0 ? Infinity
      : dirY > 0 ? (by + 1 - y) * deltaY : (y - by) * deltaY;
    let maxZ = dirZ === 0 ? Infinity
      : dirZ > 0 ? (bz + 1 - z) * deltaZ : (z - bz) * deltaZ;

    let normalX = 0, normalY = 0, normalZ = 0;
    for (let i = 0; i < 200; i++) {
      const id = this.blockAt(bx, by, bz);
      if (id !== 0 && !global.MCWorld.BLOCKS[id].liquid) {
        return { x: bx, y: by, z: bz, id, normal: { x: normalX, y: normalY, z: normalZ } };
      }
      if (maxX < maxY && maxX < maxZ) {
        bx += stepX; maxX += deltaX; normalX = -stepX; normalY = 0; normalZ = 0;
      } else if (maxY < maxZ) {
        by += stepY; maxY += deltaY; normalX = 0; normalY = -stepY; normalZ = 0;
      } else {
        bz += stepZ; maxZ += deltaZ; normalX = 0; normalY = 0; normalZ = -stepZ;
      }
      const dx = bx + 0.5 - p.x, dy = by + 0.5 - (p.y + PLAYER_EYE), dz = bz + 0.5 - p.z;
      if (dx * dx + dy * dy + dz * dz > REACH * REACH) return null;
    }
    return null;
  };

  GameEngine.prototype.updateInteraction = function (dt) {
    const target = this.raycast();
    this.target = target;

    if (this.mouse.left && target) {
      const block = global.MCWorld.BLOCKS[target.id];
      // le socle est incassable
      if (!block || !isFinite(block.hardness)) {
        this.mining = null;
        return;
      }
      if (!this.mining || this.mining.x !== target.x || this.mining.y !== target.y || this.mining.z !== target.z) {
        this.mining = { x: target.x, y: target.y, z: target.z, progress: 0, id: target.id };
      }
      const hardness = block.hardness || 1;
      this.mining.progress += dt / hardness;
      if (this.mining.progress >= 1) {
        this.world.setBlock(target.x, target.y, target.z, 0);
        this.emit("break", {
          x: target.x, y: target.y, z: target.z,
          id: target.id,
          normal: target.normal,
        });
        this.mining = null;
      } else {
        this.emit("mining", { ...this.mining });
      }
    } else if (!this.mouse.left) {
      if (this.mining) this.emit("mining", null);
      this.mining = null;
    }
  };

  /** Bascule le mode vol (double appui espace ou bouton dedie). */
  GameEngine.prototype.toggleFly = function () {
    this.player.flying = !this.player.flying;
    this.player.vy = 0;
    this.emit("fly", { flying: this.player.flying });
    return this.player.flying;
  };


  /**
   * Cherche un point d'apparition sur la terre ferme proche de
   * l'origine. Sans cela, une graine tombant sur un océan ferait
   * apparaître le joueur sous l'eau.
   */
  GameEngine.prototype.findSpawn = function () {
    const seed = this.world.seed;
    const water = global.MCWorld.WATER_LEVEL;
    const GOLDEN = Math.PI * (3 - Math.sqrt(5));
    let fallback = null;
    // spirale d'or : on s'éloigne progressivement de l'origine,
    // ce qui trouve de la terre ferme en quelques dizaines d'échantillons
    for (let i = 0; i < 30000; i++) {
      const radius = 6 * Math.sqrt(i);
      if (radius > 1400) break;
      const angle = i * GOLDEN;
      const x = Math.round(Math.cos(angle) * radius);
      const z = Math.round(Math.sin(angle) * radius);
      const terrain = global.MCWorld.terrainAt(x, z, seed);
      if (terrain.height <= water + 1) continue;
      if (!fallback) fallback = { x, z, y: terrain.height, biome: terrain.biome };
      // on privilégie une plaine ou une forêt : plus confortable
      const comfortable = terrain.height < water + 12 && terrain.biome.key !== "mountains";
      if (comfortable) return { x, z, y: terrain.height, biome: terrain.biome };
    }
    return fallback || { x: 0, z: 0, y: water + 3, biome: null };
  };

  /**
   * Place le joueur sur la surface. x et z sont des coordonnées de
   * bloc. Si la colonne est occupée (arbre, rocher), on cherche une
   * colonne libre à côté pour éviter d'apparaître dans un tronc.
   */
  GameEngine.prototype.teleportToSurface = function (x, z) {
    const water = global.MCWorld.WATER_LEVEL;
    let blockX = Math.floor(x), blockZ = Math.floor(z);
    let ground = this.world.surfaceY(blockX, blockZ);

    const clear = (cx, cz) => {
      for (let dy = 1; dy <= 3; dy++) {
        if (this.isSolid(cx, Math.round(ground) + dy, cz)) return false;
      }
      return true;
    };

    if (!clear(blockX, blockZ)) {
      const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
      for (const [dx, dz] of offsets) {
        const cx = blockX + dx, cz = blockZ + dz;
        const candidate = this.world.surfaceY(cx, cz);
        if (candidate > water && clear(cx, cz)) {
          blockX = cx; blockZ = cz; ground = candidate;
          break;
        }
      }
    }

    this.player.x = blockX + 0.5;
    this.player.z = blockZ + 0.5;
    // on émerge de l'eau : on se place au-dessus de la surface de l'eau
    this.player.y = ground <= water ? water + 2.4 : ground + 1.2;
    this.player.vy = 0;
  };

  global.MCEngine = {
    GameEngine,
    GRAVITY, TERMINAL_VELOCITY, JUMP_SPEED, WALK_SPEED, SPRINT_SPEED, FLY_SPEED,
    PLAYER_WIDTH, PLAYER_HEIGHT, PLAYER_EYE, REACH, SWIM_SPEED,
  };
})(typeof window !== "undefined" ? window : globalThis);
