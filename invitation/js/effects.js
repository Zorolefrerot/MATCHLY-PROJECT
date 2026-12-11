/* =============================================================================
   EFFETS — cœurs flottants d'ambiance & explosion de cœurs de célébration
   Aucune dépendance externe. Canvas haute densité, pause automatique.
   ========================================================================== */
(function () {
  "use strict";

  const INV = (window.INVITATION = window.INVITATION || {});

  const TAU = Math.PI * 2;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  /* ---------------------------------------------------------------------------
     Dessin d'un cœur (courbes de Bézier, pointe vers le bas)
     ------------------------------------------------------------------------- */
  function heartPath(ctx, x, y, size, rotation) {
    const s = size / 20;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(0, 6.4);
    ctx.bezierCurveTo(-1.1, 4.8, -9.6, -0.6, -9.6, -5.6);
    ctx.bezierCurveTo(-9.6, -9.4, -6.6, -11, -4.1, -11);
    ctx.bezierCurveTo(-2.1, -11, -0.9, -9.9, 0, -8.5);
    ctx.bezierCurveTo(0.9, -9.9, 2.1, -11, 4.1, -11);
    ctx.bezierCurveTo(6.6, -11, 9.6, -9.4, 9.6, -5.6);
    ctx.bezierCurveTo(9.6, -0.6, 1.1, 4.8, 0, 6.4);
    ctx.closePath();
    ctx.restore();
  }

  function drawHeart(ctx, p) {
    ctx.save();
    ctx.globalAlpha = clamp(p.alpha, 0, 1);
    ctx.fillStyle = p.color;
    if (p.glow) {
      ctx.shadowColor = p.glow;
      ctx.shadowBlur = p.size * 0.9;
    }
    heartPath(ctx, p.x, p.y, p.size, p.rotation);
    ctx.fill();
    if (p.size > 10 && p.highlight) {
      ctx.globalAlpha = clamp(p.alpha, 0, 1) * 0.4;
      ctx.fillStyle = p.highlight;
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.ellipse(
        p.x - p.size * 0.22,
        p.y - p.size * 0.2,
        p.size * 0.13,
        p.size * 0.08,
        -0.6,
        0,
        TAU
      );
      ctx.fill();
    }
    ctx.restore();
  }

  function drawDot(ctx, p) {
    ctx.save();
    ctx.globalAlpha = clamp(p.alpha, 0, 1);
    ctx.fillStyle = p.color;
    if (p.glow) {
      ctx.shadowColor = p.glow;
      ctx.shadowBlur = p.size * 2.4;
    }
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  function drawSparkle(ctx, p) {
    ctx.save();
    ctx.globalAlpha = clamp(p.alpha, 0, 1);
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rotation);
    const r = p.size;
    ctx.fillStyle = p.color;
    ctx.shadowColor = p.glow || p.color;
    ctx.shadowBlur = r * 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
    ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
    ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
    ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
    ctx.fill();
    ctx.restore();
  }

  /* ---------------------------------------------------------------------------
     Base d'un canvas plein écran avec rendu à la demande
     ------------------------------------------------------------------------- */
  class FxCanvas {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.items = [];
      this.dpr = 1;
      this.w = 0;
      this.h = 0;
      this.last = 0;
      this.raf = 0;
      this.loop = this.loop.bind(this);
      this.resize();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.dpr = dpr;
      this.w = w;
      this.h = h;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    ensureRunning() {
      if (this.raf) return;
      this.last = 0;
      this.raf = requestAnimationFrame(this.loop);
    }

    stop() {
      if (this.raf) cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.last = 0;
      this.clear();
    }

    clear() {
      if (!this.ctx) return;
      this.ctx.clearRect(0, 0, this.w, this.h);
    }

    loop(ts) {
      this.raf = 0;
      if (document.hidden) {
        this.last = 0;
        return; // relancé au retour de l'onglet
      }
      const dt = this.last ? clamp((ts - this.last) / 1000, 0, 0.05) : 1 / 60;
      this.last = ts;
      this.update(dt);
      this.render();
      if (this.items.length || this.keepAlive) {
        this.raf = requestAnimationFrame(this.loop);
      } else {
        this.clear();
      }
    }

    update() {}
    render() {}
  }

  /* ---------------------------------------------------------------------------
     Couche d'ambiance : cœurs qui montent doucement + poussière lumineuse
     ------------------------------------------------------------------------- */
  const AMBIENT_PALETTE = [
    { color: "#f2bab4", glow: "rgba(230, 150, 150, 0.35)", highlight: "#fff7f4" },
    { color: "#e79a9c", glow: "rgba(217, 111, 131, 0.4)", highlight: "#fff2ef" },
    { color: "#f7cdc4", glow: "rgba(233, 154, 163, 0.3)", highlight: "#ffffff" },
    { color: "#dd8193", glow: "rgba(192, 82, 107, 0.35)", highlight: "#ffe9e4" },
  ];

  class Ambient extends FxCanvas {
    constructor(canvas) {
      super(canvas);
      this.keepAlive = true;
      this.nextHeart = 0;
      this.nextDust = 0;
      this.active = false;
    }

    get heartCount() {
      const base = Math.sqrt((this.w * this.h) / (390 * 844));
      return Math.round(clamp(9 * base, 5, 15));
    }

    spawnHeart(prefill) {
      const palette = pick(AMBIENT_PALETTE);
      const size = rand(9, 21) * (this.w > 700 ? 1.3 : 1);
      const alpha = rand(0.22, 0.52);
      const startX = rand(this.w * 0.04, this.w * 0.96);
      const heart = {
        kind: "heart",
        x: startX,
        home: startX,
        y: prefill ? rand(this.h * 0.18, this.h + size) : this.h + size * 2,
        size,
        vx: rand(-4, 4),
        vy: rand(-26, -14) * (this.w > 700 ? 1.15 : 1),
        sway: rand(6, 18),
        swaySpeed: rand(0.4, 0.9),
        phase: rand(0, TAU),
        rotation: rand(-0.5, 0.5),
        spin: rand(-0.22, 0.22),
        baseAlpha: alpha,
        alpha: prefill ? alpha : 0,
        fadeIn: prefill ? 1 : 0,
        color: palette.color,
        glow: palette.glow,
        highlight: palette.highlight,
      };
      this.items.push(heart);
      return heart;
    }

    spawnDust(prefill) {
      const life = rand(7, 14);
      const age = prefill ? rand(0, life * 0.75) : 0;
      this.items.push({
        kind: "dust",
        x: rand(0, this.w),
        y: rand(0, this.h),
        size: rand(0.9, 2.4),
        vx: rand(-5, 5),
        vy: rand(-12, -3),
        phase: rand(0, TAU),
        alpha: 0,
        baseAlpha: rand(0.16, 0.45),
        age,
        life,
        color: "#fff4ec",
        glow: "rgba(255, 255, 255, 0.85)",
      });
    }

    start() {
      if (reduceMotion.matches) return;
      this.active = true;
      this.items = this.items.filter((p) => p.kind === "heart");
      const target = this.heartCount;
      let hearts = this.items.length;
      while (hearts < target) {
        this.spawnHeart(true);
        hearts++;
      }
      let dusts = this.items.filter((p) => p.kind === "dust").length;
      while (dusts < target * 2.5) {
        this.spawnDust(true);
        dusts++;
      }
      this.ensureRunning();
    }

    reset() {
      this.resize();
      this.items = [];
      if (this.active) this.start();
    }

    update(dt) {
      this.nextHeart -= dt;
      this.nextDust -= dt;

      if (this.nextHeart <= 0) {
        this.nextHeart = rand(0.9, 2.2);
        const hearts = this.items.reduce((n, p) => n + (p.kind === "heart" ? 1 : 0), 0);
        if (hearts < this.heartCount) this.spawnHeart(false);
      }
      if (this.nextDust <= 0) {
        this.nextDust = rand(0.3, 0.7);
        const dusts = this.items.reduce((n, p) => n + (p.kind === "dust" ? 1 : 0), 0);
        if (dusts < this.heartCount * 3) this.spawnDust(false);
      }

      for (let i = this.items.length - 1; i >= 0; i--) {
        const p = this.items[i];
        if (p.kind === "heart") {
          p.phase += dt * p.swaySpeed;
          const drift = (p.home - p.x) * 0.35 + Math.cos(p.phase) * p.sway;
          p.x += (p.vx + drift) * dt;
          p.y += p.vy * dt;
          p.rotation += p.spin * dt;
          if (p.fadeIn < 1) p.fadeIn = Math.min(1, p.fadeIn + dt * 0.7);
          p.alpha = p.baseAlpha * p.fadeIn;
          if (p.y < -p.size * 2.5) this.items.splice(i, 1);
        } else {
          p.age += dt;
          p.phase += dt;
          p.x += (p.vx + Math.cos(p.phase) * 2.4) * dt;
          p.y += p.vy * dt;
          const t = clamp(p.age / p.life, 0, 1);
          p.alpha = p.baseAlpha * Math.sin(Math.PI * t);
          if (p.age >= p.life) this.items.splice(i, 1);
        }
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      for (const p of this.items) {
        if (p.kind === "heart") drawHeart(ctx, p);
        else drawDot(ctx, p);
      }
    }
  }

  /* ---------------------------------------------------------------------------
     Explosion de cœurs (clic sur OUI)
     ------------------------------------------------------------------------- */
  const CELEBRATION_COLORS = [
    ["#e8627f", "rgba(232, 98, 127, 0.55)"],
    ["#d4435f", "rgba(212, 67, 95, 0.5)"],
    ["#f08a9d", "rgba(240, 138, 157, 0.5)"],
    ["#f7b1bd", "rgba(247, 177, 189, 0.45)"],
    ["#c2304e", "rgba(194, 48, 78, 0.5)"],
    ["#ff9fb0", "rgba(255, 159, 176, 0.5)"],
    ["#e8b25f", "rgba(232, 178, 95, 0.4)"],
    ["#ffffff", "rgba(255, 255, 255, 0.7)"],
  ];

  class Celebration extends FxCanvas {
    constructor(canvas) {
      super(canvas);
      this.gravity = 250;
    }

    burst(x, y, strength = 1) {
      const isPhone = this.w < 600;
      const count = Math.round((isPhone ? 74 : 116) * strength);
      for (let i = 0; i < count; i++) {
        const [color, glow] = pick(CELEBRATION_COLORS);
        const angle = rand(-Math.PI * 0.94, -Math.PI * 0.06);
        const speed = rand(160, 600) * (isPhone ? 0.84 : 1);
        const roll = Math.random();
        this.items.push({
          kind: roll < 0.86 ? "heart" : roll < 0.94 ? "sparkle" : "dot",
          x: x + rand(-14, 14),
          y: y + rand(-14, 14),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(40, 150),
          size: rand(7, 19),
          rotation: rand(-0.8, 0.8),
          spin: rand(-7, 7),
          color,
          glow,
          highlight: "rgba(255,255,255,0.9)",
          alpha: 1,
          age: 0,
          life: rand(1.8, 3.4),
          drag: rand(0.986, 0.995),
          flutter: rand(0.6, 2.2),
          phase: rand(0, TAU),
          rise: Math.random() < 0.32,
        });
      }
      this.ensureRunning();
    }

    /** Pluie montante de cœurs pendant la célébration */
    rain(duration = 2600) {
      const end = performance.now() + duration;
      const isPhone = this.w < 600;
      const spawn = () => {
        if (performance.now() > end || document.hidden) {
          if (performance.now() <= end) setTimeout(spawn, 200);
          return;
        }
        for (let i = 0; i < (isPhone ? 2 : 3); i++) {
          const [color, glow] = pick(CELEBRATION_COLORS);
          this.items.push({
            kind: Math.random() < 0.72 ? "heart" : "sparkle",
            x: rand(0, this.w),
            y: this.h + rand(10, 70),
            vx: rand(-16, 16),
            vy: rand(-160, -70),
            size: rand(7, 16),
            rotation: rand(-1, 1),
            spin: rand(-2.4, 2.4),
            color,
            glow,
            highlight: "rgba(255,255,255,0.9)",
            alpha: 1,
            age: 0,
            life: rand(2.8, 4.8),
            drag: 0.999,
            flutter: rand(0.8, 1.8),
            phase: rand(0, TAU),
            rise: true,
          });
        }
        this.ensureRunning();
        setTimeout(spawn, 95);
      };
      spawn();
    }

    update(dt) {
      for (let i = this.items.length - 1; i >= 0; i--) {
        const p = this.items[i];
        p.age += dt;
        p.phase += dt * p.flutter;
        p.vy += (p.rise ? 16 : this.gravity) * dt;
        p.vx *= p.drag;
        p.vy *= p.drag;
        p.x += (p.vx + Math.cos(p.phase) * 12) * dt;
        p.y += p.vy * dt;
        p.rotation += p.spin * dt;
        const t = p.age / p.life;
        p.alpha = t < 0.72 ? 1 : clamp((1 - t) / 0.28, 0, 1);
        if (p.age >= p.life || p.y > this.h + 90) this.items.splice(i, 1);
      }
    }

    render() {
      const ctx = this.ctx;
      ctx.clearRect(0, 0, this.w, this.h);
      for (const p of this.items) {
        if (p.kind === "heart") drawHeart(ctx, p);
        else if (p.kind === "sparkle") drawSparkle(ctx, p);
        else drawDot(ctx, p);
      }
    }
  }

  /* ---------------------------------------------------------------------------
     Mise en place
     ------------------------------------------------------------------------- */
  const ambientCanvas = document.getElementById("fx-ambient");
  const ambient = ambientCanvas ? new Ambient(ambientCanvas) : null;

  let celebration = null;

  function getCelebration() {
    if (!celebration) {
      const canvas = document.createElement("canvas");
      canvas.className = "fx fx--confetti";
      canvas.setAttribute("aria-hidden", "true");
      document.body.appendChild(canvas);
      celebration = new Celebration(canvas);
    }
    return celebration;
  }

  let resizeTimer = 0;
  window.addEventListener(
    "resize",
    () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (ambient) ambient.reset();
        if (celebration) celebration.resize();
      }, 180);
    },
    { passive: true }
  );

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (ambient && ambient.active) ambient.ensureRunning();
    if (celebration && celebration.items.length) celebration.ensureRunning();
  });

  INV.effects = {
    ambient,
    startAmbient() {
      if (ambient) ambient.start();
    },
    stopAmbient() {
      if (ambient) {
        ambient.active = false;
        ambient.items = [];
        ambient.stop();
      }
    },
    /** Petite volée d'étincelles dorées quand l'enveloppe s'ouvre */
    sparkleAt(x, y, count = 26) {
      if (reduceMotion.matches) return;
      const fx = getCelebration();
      for (let i = 0; i < count; i++) {
        const angle = rand(-Math.PI, Math.PI);
        const speed = rand(60, 240);
        fx.items.push({
          kind: Math.random() < 0.55 ? "sparkle" : "heart",
          x: x + rand(-16, 16),
          y: y + rand(-16, 16),
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - rand(20, 90),
          size: rand(4, 11),
          rotation: rand(-1, 1),
          spin: rand(-4, 4),
          color: pick(["#f6d9b0", "#ffe9e4", "#f2bab4", "#e79a9c", "#ffffff"]),
          glow: "rgba(255, 226, 214, 0.8)",
          highlight: "#ffffff",
          alpha: 1,
          age: 0,
          life: rand(1.1, 2.2),
          drag: 0.97,
          flutter: rand(1, 2.6),
          phase: rand(0, TAU),
          rise: Math.random() < 0.4,
        });
      }
      fx.ensureRunning();
    },
    celebrate(x, y) {
      const fx = getCelebration();
      if (reduceMotion.matches) {
        fx.burst(x, y, 0.5);
        return;
      }
      fx.burst(x, y, 1);
      fx.rain(2800);
      setTimeout(() => {
        fx.burst(window.innerWidth * 0.16, window.innerHeight * 0.7, 0.55);
        fx.burst(window.innerWidth * 0.84, window.innerHeight * 0.62, 0.55);
      }, 280);
      setTimeout(() => fx.burst(window.innerWidth * 0.5, window.innerHeight * 0.34, 0.5), 640);
    },
    get celebration() {
      return getCelebration();
    },
  };
})();
