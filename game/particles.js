/* ============================================================
   MATCHLY — Particules
   ------------------------------------------------------------
   Petits débris projetés quand un bloc est cassé. Chaque
   particule est un quad orienté vers la caméra, teinté avec la
   couleur moyenne de la texture du bloc d'origine.

   Le pool est fixe : pas d'allocation pendant le jeu (les
   téléphones Android n'aiment pas les rafales de GC).
   ============================================================ */
(function (global) {
  "use strict";

  const MAX_PARTICLES = 480;
  const FLOATS_PER_VERTEX = 8;   // x y z r g b u v

  function Particles(maxCount) {
    this.max = maxCount || MAX_PARTICLES;
    this.count = 0;
    this.capacity = this.max;

    this.px = new Float32Array(this.max);
    this.py = new Float32Array(this.max);
    this.pz = new Float32Array(this.max);
    this.vx = new Float32Array(this.max);
    this.vy = new Float32Array(this.max);
    this.vz = new Float32Array(this.max);
    this.life = new Float32Array(this.max);
    this.maxLife = new Float32Array(this.max);
    this.size = new Float32Array(this.max);
    this.cr = new Float32Array(this.max);
    this.cg = new Float32Array(this.max);
    this.cb = new Float32Array(this.max);
    this.gravity = new Float32Array(this.max);
    this.bounce = new Uint8Array(this.max);

    // données envoyées au GPU (4 sommets par particule)
    this.vertices = new Float32Array(this.capacity * 4 * FLOATS_PER_VERTEX);
    this.vertexCount = 0;
  }

  /** Ajoute une particule (les tableaux sont pré-alloués). */
  Particles.prototype.spawn = function (x, y, z, vx, vy, vz, color, size, life, gravity) {
    let index = this.count;
    if (index >= this.max) {
      // le pool est plein : on remplace la particule la plus ancienne
      index = this._oldest();
    } else {
      this.count++;
    }
    this.px[index] = x; this.py[index] = y; this.pz[index] = z;
    this.vx[index] = vx; this.vy[index] = vy; this.vz[index] = vz;
    this.life[index] = life; this.maxLife[index] = life;
    this.size[index] = size;
    this.cr[index] = color[0]; this.cg[index] = color[1]; this.cb[index] = color[2];
    this.gravity[index] = gravity == null ? 18 : gravity;
    this.bounce[index] = 1;
  };

  Particles.prototype._oldest = function () {
    let best = 0, bestLife = Infinity;
    for (let i = 0; i < this.count; i++) {
      if (this.life[i] < bestLife) { bestLife = this.life[i]; best = i; }
    }
    return best;
  };

  /**
   * Met à jour les particules.
   * @param {number} dt pas de temps en secondes
   * @param {function} isSolid (x,y,z) => bool pour les rebonds
   */
  Particles.prototype.update = function (dt, isSolid) {
    let write = 0;
    for (let i = 0; i < this.count; i++) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) continue;

      this.vy[i] -= this.gravity[i] * dt;
      const nx = this.px[i] + this.vx[i] * dt;
      const ny = this.py[i] + this.vy[i] * dt;
      const nz = this.pz[i] + this.vz[i] * dt;

      if (isSolid && this.bounce[i]) {
        if (isSolid(Math.floor(nx), Math.floor(this.py[i]), Math.floor(this.pz[i]))) {
          this.vx[i] *= -0.32;
        } else { this.px[i] = nx; }
        if (isSolid(Math.floor(this.px[i]), Math.floor(ny), Math.floor(this.pz[i]))) {
          this.vy[i] *= -0.28;
          this.vx[i] *= 0.7; this.vz[i] *= 0.7;
        } else { this.py[i] = ny; }
        if (isSolid(Math.floor(this.px[i]), Math.floor(this.py[i]), Math.floor(nz))) {
          this.vz[i] *= -0.32;
        } else { this.pz[i] = nz; }
      } else {
        this.px[i] = nx; this.py[i] = ny; this.pz[i] = nz;
      }

      // compaction : on ramène les particules vivantes au début
      if (write !== i) {
        this.px[write] = this.px[i]; this.py[write] = this.py[i]; this.pz[write] = this.pz[i];
        this.vx[write] = this.vx[i]; this.vy[write] = this.vy[i]; this.vz[write] = this.vz[i];
        this.life[write] = this.life[i]; this.maxLife[write] = this.maxLife[i];
        this.size[write] = this.size[i];
        this.cr[write] = this.cr[i]; this.cg[write] = this.cg[i]; this.cb[write] = this.cb[i];
        this.gravity[write] = this.gravity[i]; this.bounce[write] = this.bounce[i];
      }
      write++;
    }
    this.count = write;
  };

  /**
   * Construit les sommets des quads orientés vers la caméra.
   * @param {number[]} right vecteur droit de la caméra
   * @param {number[]} up vecteur haut de la caméra
   */
  Particles.prototype.build = function (right, up) {
    const vertices = this.vertices;
    let offset = 0;
    const rx = right[0], ry = right[1], rz = right[2];
    const ux = up[0], uy = up[1], uz = up[2];

    for (let i = 0; i < this.count; i++) {
      const fade = Math.min(1, this.life[i] / Math.max(0.0001, this.maxLife[i] * 0.45));
      const s = this.size[i] * (0.55 + 0.45 * fade);
      const hx = rx * s, hy = ry * s, hz = rz * s;
      const vx = ux * s, vy = uy * s, vz = uz * s;
      const x = this.px[i], y = this.py[i], z = this.pz[i];
      const r = this.cr[i], g = this.cg[i], b = this.cb[i];

      // quad : -h-v, +h-v, +h+v, -h+v
      const corners = [
        [-hx - vx, -hy - vy, -hz - vz, 0, 0],
        [hx - vx, hy - vy, hz - vz, 1, 0],
        [hx + vx, hy + vy, hz + vz, 1, 1],
        [-hx + vx, -hy + vy, -hz + vz, 0, 1],
      ];
      for (let c = 0; c < 4; c++) {
        const p = corners[c];
        vertices[offset] = x + p[0];
        vertices[offset + 1] = y + p[1];
        vertices[offset + 2] = z + p[2];
        vertices[offset + 3] = r;
        vertices[offset + 4] = g;
        vertices[offset + 5] = b;
        vertices[offset + 6] = p[3];
        vertices[offset + 7] = p[4];
        offset += FLOATS_PER_VERTEX;
      }
    }
    this.vertexCount = this.count * 4;
    return this.vertexCount;
  };

  /**
   * Éclaire un bloc cassé : des débris s'éparpillent depuis le centre.
   * @param {number[]} color couleur moyenne de la texture
   */
  Particles.prototype.burst = function (x, y, z, color, count, sizeScale) {
    const n = count || 14;
    const s = sizeScale || 1;
    for (let i = 0; i < n; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 1.4 + Math.random() * 2.6;
      const vy = 2.2 + Math.random() * 3.4;
      const jitter = 0.28;
      const shade = 0.78 + Math.random() * 0.42;
      this.spawn(
        x + (Math.random() - 0.5) * jitter,
        y + (Math.random() - 0.5) * jitter,
        z + (Math.random() - 0.5) * jitter,
        Math.cos(angle) * speed,
        vy,
        Math.sin(angle) * speed,
        [color[0] * shade, color[1] * shade, color[2] * shade],
        (0.07 + Math.random() * 0.07) * s,
        0.55 + Math.random() * 0.75,
        19,
      );
    }
  };

  Particles.prototype.clear = function () { this.count = 0; this.vertexCount = 0; };

  global.MCParticles = { Particles, MAX_PARTICLES, FLOATS_PER_VERTEX };
})(typeof window !== "undefined" ? window : globalThis);
