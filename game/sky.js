/* ============================================================
   MATCHLY — Ciel, soleil et cycle jour/nuit
   ------------------------------------------------------------
   Modèle de l'atmosphère :
     · direction du soleil et de la lune (course circulaire)
     · dégradé zénith / horizon, teinte de lever et de coucher
     · lumière directionnelle (couleur + intensité) et ambiante
     · textures procédurales de nuages et d'étoiles

   Le rendu du ciel lui-même est fait par renderer.js ; ce module
   fournit le modèle et les textures.
   ============================================================ */
(function (global) {
  "use strict";

  const TAU = Math.PI * 2;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smoothstep(edge0, edge1, x) {
    const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function mix(a, b, t) { return a + (b - a) * t; }
  function mixColor(a, b, t) {
    return [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
  }

  /* ---------- palettes ---------- */

  const NIGHT = {
    zenith: [0.016, 0.028, 0.075],
    horizon: [0.05, 0.075, 0.16],
    ambient: [0.10, 0.13, 0.22],
  };
  const DAWN = {
    zenith: [0.16, 0.30, 0.62],
    horizon: [0.92, 0.52, 0.32],
    ambient: [0.30, 0.28, 0.32],
  };
  const DAY = {
    zenith: [0.22, 0.47, 0.88],
    horizon: [0.66, 0.82, 0.97],
    ambient: [0.42, 0.46, 0.54],
  };
  const SUN_LOW = [1.0, 0.62, 0.30];
  const SUN_HIGH = [1.0, 0.97, 0.88];
  const MOON_COLOR = [0.42, 0.52, 0.78];

  /**
   * Crée le modèle de ciel.
   * @param {number} startTime heure du cycle dans [0 ; 1[ (0 = minuit)
   */
  function Sky(startTime) {
    this.time = startTime == null ? 0.32 : ((startTime % 1) + 1) % 1;
    this.dayLength = 600;      // secondes pour un cycle complet
    this.paused = false;

    this.sunDir = [0, 1, 0];
    this.moonDir = [0, -1, 0];
    this.sunColor = [1, 1, 1];
    this.ambient = [0.4, 0.4, 0.5];
    this.zenith = DAY.zenith.slice();
    this.horizon = DAY.horizon.slice();
    this.fogColor = DAY.horizon.slice();
    this.glow = [0.3, 0.2, 0.1];
    this.nightFactor = 0;
    this.dayFactor = 1;
    this.sunElevation = 1;
    this.sunsetFactor = 0;
    this.timeLabel = "06:00";

    this.update(0);
  }

  /** Avance le cycle. `dt` en secondes. */
  Sky.prototype.update = function (dt) {
    if (!this.paused && this.dayLength > 0) {
      this.time = (this.time + dt / this.dayLength) % 1;
    }

    // angle du soleil : 0.25 = lever, 0.5 = zénith, 0.75 = coucher
    const angle = (this.time - 0.25) * TAU;
    const elevation = Math.sin(angle);
    const horizontal = Math.cos(angle);
    const length = Math.hypot(horizontal, elevation, 0.28);
    this.sunDir = [horizontal / length, elevation / length, 0.28 / length];
    this.moonDir = [-this.sunDir[0], -this.sunDir[1], -this.sunDir[2]];
    this.sunElevation = elevation;

    // jour / nuit / aube-couchée
    const day = smoothstep(-0.10, 0.22, elevation);
    const night = smoothstep(0.06, -0.18, elevation);
    const sunset = 1 - Math.min(1, Math.abs(elevation) / 0.28);
    this.dayFactor = day;
    this.nightFactor = night;
    this.sunsetFactor = sunset * (1 - night * 0.55);

    // ciel : nuit → jour, avec une teinte chaude près de l'horizon
    let zenith = mixColor(NIGHT.zenith, DAY.zenith, day);
    let horizon = mixColor(NIGHT.horizon, DAY.horizon, day);
    if (this.sunsetFactor > 0.001) {
      const warm = DAWN.horizon;
      horizon = mixColor(horizon, warm, this.sunsetFactor * 0.85);
      zenith = mixColor(zenith, DAWN.zenith, this.sunsetFactor * 0.35);
    }
    this.zenith = zenith;
    this.horizon = horizon;

    // lumière directe : chaude à l'horizon, blanche à midi
    const sunStrength = smoothstep(-0.16, 0.16, elevation);
    const moonStrength = smoothstep(0.06, -0.22, elevation) * 0.34;
    const direct = mixColor(SUN_LOW, SUN_HIGH, smoothstep(0.05, 0.45, elevation));
    this.sunColor = mixColor(MOON_COLOR, direct, sunStrength / (sunStrength + moonStrength + 0.0001));
    const intensity = sunStrength + moonStrength;
    this.sunColor = [this.sunColor[0] * intensity, this.sunColor[1] * intensity, this.sunColor[2] * intensity];

    // ambiante : ciel + rebond du sol
    let ambient = mixColor(NIGHT.ambient, DAY.ambient, day);
    if (this.sunsetFactor > 0.001) ambient = mixColor(ambient, DAWN.ambient, this.sunsetFactor * 0.5);
    this.ambient = ambient;

    // halo solaire dans le ciel
    const glowStrength = Math.pow(Math.max(0, 1 - Math.abs(elevation) * 1.6), 2);
    this.glow = [
      (0.42 * sunStrength + 0.55 * this.sunsetFactor) * glowStrength,
      (0.30 * sunStrength + 0.30 * this.sunsetFactor) * glowStrength,
      (0.16 * sunStrength + 0.14 * this.sunsetFactor) * glowStrength,
    ];

    // couleur de brouillard : l'horizon, légèrementdésaturé vers le gris
    this.fogColor = mixColor(horizon, zenith, 0.18);

    // heure affichée
    const totalMinutes = Math.floor(this.time * 24 * 60);
    const hours = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
    const minutes = String(totalMinutes % 60).padStart(2, "0");
    this.timeLabel = hours + ":" + minutes;

    return this;
  };

  /** Réglage manuel de l'heure (0 = minuit, 0.5 = midi). */
  Sky.prototype.setTime = function (time) {
    this.time = ((time % 1) + 1) % 1;
    return this.update(0);
  };

  /* ---------- textures procédurales ---------- */

  function hash2(x, y, seed) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b9);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function smooth(t) { return t * t * (3 - 2 * t); }

  /** Bruit de valeur cyclique (tuilable) sur une période donnée. */
  function tileNoise(x, y, period, seed) {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const u = smooth(xf), v = smooth(yf);
    const wrap = (n) => ((n % period) + period) % period;
    const x0 = wrap(xi), x1 = wrap(xi + 1), y0 = wrap(yi), y1 = wrap(yi + 1);
    const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
    const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
    const top = a + (b - a) * u;
    const bottom = c + (d - c) * u;
    return (top + (bottom - top) * v) * 2 - 1;
  }

  function tileFbm(x, y, basePeriod, seed, octaves) {
    let amplitude = 1, frequency = 1, total = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      total += tileNoise(x * frequency, y * frequency, basePeriod * frequency, seed + i * 7919) * amplitude;
      norm += amplitude;
      amplitude *= 0.52;
      frequency *= 2;
    }
    return total / norm;
  }

  /**
   * Texture de nuages : nuageux doux et étalé, tuilable.
   * Canal alpha = opacité du nuage, RGB = luminance.
   */
  function buildCloudTexture(size) {
    size = size || 256;
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(size, size);
    const data = image.data;
    const period = 8;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * period;
        const v = (y / size) * period;
        let n = tileFbm(u, v, period, 1337, 4) * 0.5 + 0.5;
        // les nuages s'agglomèrent : on écrête les valeurs faibles
        n = smoothstep(0.48, 0.78, n);
        const i = (y * size + x) * 4;
        const lum = Math.round(215 + n * 40);
        data[i] = lum; data[i + 1] = lum; data[i + 2] = 255;
        data[i + 3] = Math.round(n * 235);
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  /** Texture d'étoiles : points lumineux sur fond transparent. */
  function buildStarTexture(size) {
    size = size || 256;
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, size, size);
    const count = Math.round(size * size / 260);
    for (let i = 0; i < count; i++) {
      const x = hash2(i, 7, 991) * size;
      const y = hash2(i, 13, 4477) * size;
      const bright = hash2(i, 29, 551);
      const radius = bright > 0.94 ? 1.8 : bright > 0.75 ? 1.2 : 0.8;
      const alpha = 0.35 + bright * 0.65;
      ctx.fillStyle = "rgba(255,255,255," + alpha.toFixed(3) + ")";
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    return canvas;
  }

  global.MCSky = {
    Sky, buildCloudTexture, buildStarTexture,
    clamp, smoothstep, mix, mixColor,
  };
})(typeof window !== "undefined" ? window : globalThis);
