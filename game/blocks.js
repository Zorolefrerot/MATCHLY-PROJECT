/* ============================================================
   MATCHLY — Générateur de textures pixel-art (style Minecraft)
   Tout est généré en SVG procédural, aucun fichier image requis.
   Expose window.MC = { textures, hearts, food, panorama }
   ============================================================ */
(function () {
  "use strict";
  const GRID = 16;

  /* ---------- utilitaires aléatoires/couleurs ---------- */
  function hashSeed(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let s = seed >>> 0;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  function clamp(v) { return v < 0 ? 0 : v > 255 ? 255 : v; }
  function hexToRgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function toHex(r, g, b) { return "#" + [r, g, b].map(x => clamp(Math.round(x)).toString(16).padStart(2, "0")).join(""); }
  function shade(hex, amt) {
    if (typeof hex !== "string" || hex[0] !== "#") return hex;
    const [r, g, b] = hexToRgb(hex);
    return toHex(r + amt, g + amt, b + amt);
  }

  function empty() { return Array.from({ length: GRID }, () => Array(GRID).fill(null)); }

  function noiseFill(base, seed, variance) {
    variance = variance == null ? 16 : variance;
    const r = rng(hashSeed(seed));
    const grid = [];
    for (let y = 0; y < GRID; y++) {
      const row = [];
      for (let x = 0; x < GRID; x++) row.push(shade(base, (r() - 0.5) * 2 * variance));
      grid.push(row);
    }
    return grid;
  }

  function gridToSVG(grid, size) {
    size = size || 64;
    const cell = size / GRID;
    let rects = "";
    for (let y = 0; y < GRID; y++) {
      let x = 0;
      while (x < GRID) {
        const c = grid[y][x];
        if (c == null) { x++; continue; }
        let w = 1;
        while (x + w < GRID && grid[y][x + w] === c) w++;
        rects += `<rect x="${(x * cell).toFixed(2)}" y="${(y * cell).toFixed(2)}" width="${(w * cell).toFixed(2)}" height="${cell.toFixed(2)}" fill="${c}"/>`;
        x += w;
      }
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">${rects}</svg>`;
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  }

  /* ---------- blocs simples ---------- */
  function ore(speck, seed) {
    const g = noiseFill("#8a8a8a", seed + "-b", 10);
    const r = rng(hashSeed(seed + "-s"));
    for (let i = 0; i < 11; i++) {
      const cx = 2 + Math.floor(r() * 12), cy = 2 + Math.floor(r() * 12);
      const cells = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
      cells.forEach(([dx, dy]) => {
        const nx = cx + dx, ny = cy + dy;
        if (nx >= 0 && nx < GRID && ny >= 0 && ny < GRID) g[ny][nx] = shade(speck, (r() - 0.5) * 34);
      });
    }
    return g;
  }

  function grass() {
    const top = noiseFill("#6abe30", "grass-top", 12);
    const dirt = noiseFill("#7a5536", "grass-dirt", 16);
    const g = dirt.map(r => r.slice());
    for (let y = 0; y < 4; y++) for (let x = 0; x < GRID; x++) g[y][x] = top[y][x];
    const r = rng(hashSeed("grass-fringe"));
    for (let x = 0; x < GRID; x++) if (r() < 0.28) g[4][x] = top[0][x];
    return g;
  }

  function grassTop() {
    return noiseFill("#6abe30", "grass-top", 12);
  }

  function logTop() {
    const g = noiseFill("#8a6a41", "logtop", 10);
    const r = rng(hashSeed("logrings"));
    const cx = 7.5, cy = 7.5;
    for (let y = 0; y < GRID; y++) {
      for (let x = 0; x < GRID; x++) {
        const d = Math.hypot(x - cx, y - cy);
        if (Math.abs(d - 5) < 0.9 || Math.abs(d - 2.2) < 0.8) g[y][x] = shade(g[y][x], -26);
      }
    }
    return g;
  }

  function planks() {
    const g = noiseFill("#b5894e", "plank", 10);
    for (let y = 0; y < GRID; y++) {
      if (y % 4 === 0 || y % 4 === 3) for (let x = 0; x < GRID; x++) g[y][x] = shade(g[y][x], -16);
    }
    const r = rng(hashSeed("plank-seam"));
    for (let band = 0; band < 4; band++) {
      const sx = Math.floor(r() * 6);
      for (let y = band * 4; y < band * 4 + 4 && y < GRID; y++) g[y][sx] = shade(g[y][sx], -22);
    }
    return g;
  }

  function log() {
    const bark = noiseFill("#5a3f23", "logbark", 10);
    const g = bark.map(r => r.slice());
    const r = rng(hashSeed("logstreak"));
    for (let x = 0; x < GRID; x++) {
      const d = (r() - 0.5) * 18;
      for (let y = 0; y < GRID; y++) g[y][x] = shade(bark[y][x], d * (y % 2 ? 1 : -1));
    }
    return g;
  }

  function cobblestone() {
    const g = noiseFill("#8a8a8a", "cob", 8);
    const r = rng(hashSeed("cob-bl"));
    for (let i = 0; i < 28; i++) {
      const cx = Math.floor(r() * GRID), cy = Math.floor(r() * GRID), rad = 1 + Math.floor(r() * 2);
      for (let y = -rad; y <= rad; y++) for (let x = -rad; x <= rad; x++) {
        const nx = cx + x, ny = cy + y;
        if (nx >= 0 && nx < GRID && ny >= 0 && ny < GRID && (x * x + y * y) <= rad * rad)
          g[ny][nx] = shade(r() < 0.5 ? "#565656" : "#6e6e6e", (r() - 0.5) * 18);
      }
    }
    return g;
  }

  function glass() {
    const g = empty();
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) g[y][x] = "rgba(206,238,255,0.16)";
    for (let i = 0; i < GRID; i++) { g[0][i] = "#dff4ff"; g[GRID - 1][i] = "#bfe6ff"; g[i][0] = "#dff4ff"; g[i][GRID - 1] = "#bfe6ff"; }
    g[1][1] = "#ffffff"; g[1][GRID - 2] = "#ffffff"; g[GRID - 2][1] = "#ffffff";
    return g;
  }

  function leaves() {
    const g = empty();
    const r = rng(hashSeed("leaves"));
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      // trou dans le feuillage (alpha nul)
      if (r() < 0.16) { g[y][x] = null; continue; }
      const base = r() < 0.5 ? "#3f8f2c" : "#4ca336";
      g[y][x] = shade(base, (r() - 0.5) * 26);
    }
    return g;
  }

  function water() {
    const g = empty();
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const base = ((x + y) % 2 === 0) ? "#2f6fd0" : "#3a7fe0";
      g[y][x] = shade(base, (rng(hashSeed("w" + x + y))() - 0.5) * 14);
    }
    return g;
  }

  function tnt() {
    const g = noiseFill("#c0392b", "tnt", 8);
    for (let y = 6; y < 10; y++) for (let x = 0; x < GRID; x++) g[y][x] = shade("#f1f1f1", ((x + y) % 2 ? -6 : 6));
    for (let x = 0; x < GRID; x++) { g[5][x] = "#202020"; g[10][x] = "#202020"; }
    // lettres TNT (approximatif)
    for (let x = 2; x < 5; x++) g[7][x] = "#202020";
    for (let x = 6; x < 10; x++) { g[7][x] = "#202020"; g[8][x] = "#202020"; }
    for (let x = 11; x < 14; x++) g[7][x] = "#202020";
    return g;
  }

  function craftingTable() {
    const top = noiseFill("#8a5a2b", "craft-top", 9);
    const side = noiseFill("#6b4423", "craft-side", 12);
    const g = side.map(r => r.slice());
    for (let y = 0; y < 4; y++) for (let x = 0; x < GRID; x++) g[y][x] = top[y][x];
    for (let y = 0; y < 4; y++) for (let x = 0; x < GRID; x++) if (x === 5 || y === 2) g[y][x] = shade(top[y][x], -24);
    // outils sur le côté
    for (let y = 5; y < 14; y++) g[y][3] = "#caa14a", g[y][4] = shade("#caa14a", -20);
    for (let y = 6; y < 13; y++) g[y][11] = "#9a9a9a", g[y][12] = shade("#9a9a9a", -20);
    for (let x = 6; x < 10; x++) g[13][x] = "#7fe9ff";
    return g;
  }

  function furnace() {
    const g = noiseFill("#8a8a8a", "furn", 10);
    for (let y = 0; y < 3; y++) for (let x = 0; x < GRID; x++) g[y][x] = shade(g[y][x], 42);
    for (let y = 4; y < 13; y++) for (let x = 4; x < 12; x++) {
      if ((y === 4 || y === 5) && (x === 4 || x === 11)) continue;
      g[y][x] = "#1c1c1c";
    }
    for (let y = 10; y < 13; y++) for (let x = 5; x < 11; x++) g[y][x] = (x + y) % 2 === 0 ? "#e2772b" : "#f2b03a";
    return g;
  }

  function chest() {
    const g = noiseFill("#7a4f28", "chest", 12);
    for (let x = 0; x < GRID; x++) { g[3][x] = shade(g[3][x], -28); }
    for (let x = 0; x < GRID; x++) g[4][x] = "#3a2613";
    for (let y = 5; y < 9; y++) for (let x = 7; x < 9; x++) g[y][x] = "#caa14a";
    for (let y = 6; y < 8; y++) g[y][8] = "#3a2613";
    return g;
  }

  function bookshelf() {
    const g = noiseFill("#7a4f28", "bshelf", 12);
    for (let x = 0; x < GRID; x++) { g[0][x] = shade(g[0][x], -20); g[GRID - 1][x] = shade(g[GRID - 1][x], -20); }
    for (let y = 0; y < GRID; y++) { g[y][0] = shade(g[y][0], -20); g[y][GRID - 1] = shade(g[y][GRID - 1], -20); }
    for (let x = 0; x < GRID; x++) { g[5][x] = shade(g[5][x], -20); g[10][x] = shade(g[10][x], -20); }
    const colors = ["#b02b2b", "#2b6fb0", "#2bb04a", "#b0a02b", "#7b2bb0", "#b0622b"];
    let ci = 0;
    for (let band = 1; band < 15; band += 5) {
      for (let y = band; y < band + 4 && y < 15; y++) for (let x = 1; x < 15; x++) {
        if (x % 3 === 0) g[y][x] = "#3a2613"; else g[y][x] = colors[(ci++) % colors.length];
      }
    }
    return g;
  }

  /* ---------- neige ---------- */
  function snowTop() {
    const g = noiseFill("#f2f7fb", "snow-top", 9);
    const r = rng(hashSeed("snow-spark"));
    for (let i = 0; i < 26; i++) {
      const x = Math.floor(r() * GRID), y = Math.floor(r() * GRID);
      g[y][x] = "#ffffff";
    }
    return g;
  }
  function snowSide() {
    const g = noiseFill("#8a6a4a", "snow-side", 14);
    const top = snowTop();
    for (let y = 0; y < 4; y++) for (let x = 0; x < GRID; x++) g[y][x] = top[y][x];
    const r = rng(hashSeed("snow-fringe"));
    for (let x = 0; x < GRID; x++) if (r() < 0.4) g[4][x] = top[0][x];
    return g;
  }

  /* ---------- végétation (modèles en croix) ---------- */
  function shortGrass() {
    const g = empty();
    const r = rng(hashSeed("tall-grass"));
    for (let i = 0; i < 9; i++) {
      const x = 1 + Math.floor(r() * 14);
      const height = 6 + Math.floor(r() * 8);
      const green = r() < 0.5 ? "#4f9e2a" : "#63bb38";
      for (let y = GRID - height; y < GRID; y++) {
        const bend = Math.round((GRID - y) * 0.28 * (r() < 0.5 ? 1 : -1));
        const px = x + bend;
        if (px < 0 || px >= GRID) continue;
        g[y][px] = shade(green, (r() - 0.5) * 22);
      }
    }
    return g;
  }
  function flower(petal, center, seedName) {
    const g = empty();
    const r = rng(hashSeed(seedName));
    const stemX = 8, baseY = GRID - 1;
    for (let y = baseY; y > baseY - 8; y--) g[y][stemX] = shade("#3f8f2c", (r() - 0.5) * 16);
    const topY = baseY - 8;
    const petals = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
    for (const [dx, dy] of petals) {
      const x = stemX + dx, y = topY + dy;
      if (x < 0 || x >= GRID || y < 0 || y >= GRID) continue;
      g[y][x] = shade(petal, (r() - 0.5) * 18);
    }
    g[topY][stemX] = center;
    g[topY - 1][stemX] = shade(petal, 26);
    return g;
  }

  /* ---------- arbres variés ---------- */
  function birchLog() {
    const g = noiseFill("#d8d2c4", "birch-bark", 8);
    const r = rng(hashSeed("birch-marks"));
    for (let i = 0; i < 7; i++) {
      const x = Math.floor(r() * GRID), y = Math.floor(r() * GRID);
      const w = 1 + Math.floor(r() * 3);
      for (let k = 0; k < w; k++) if (x + k < GRID) g[y][x + k] = "#4a4a44";
    }
    return g;
  }
  function birchLeaves() {
    const g = empty();
    const r = rng(hashSeed("birch-leaves"));
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      if (r() < 0.18) { g[y][x] = null; continue; }
      const base = r() < 0.5 ? "#5aa832" : "#74c247";
      g[y][x] = shade(base, (r() - 0.5) * 26);
    }
    return g;
  }
  function spruceLog() {
    const g = noiseFill("#3b2a16", "spruce-bark", 12);
    const r = rng(hashSeed("spruce-streak"));
    for (let x = 0; x < GRID; x++) {
      const d = (r() - 0.5) * 22;
      for (let y = 0; y < GRID; y++) g[y][x] = shade(g[y][x], d * (y % 2 ? 1 : -1));
    }
    return g;
  }
  function spruceLeaves() {
    const g = empty();
    const r = rng(hashSeed("spruce-leaves"));
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      if (r() < 0.2) { g[y][x] = null; continue; }
      const base = r() < 0.5 ? "#2d6b35" : "#3a7d3f";
      g[y][x] = shade(base, (r() - 0.5) * 24);
    }
    return g;
  }
  function cactus() {
    const g = noiseFill("#4c7a32", "cactus", 12);
    for (let y = 0; y < GRID; y++) { g[y][0] = shade(g[y][0], -28); g[y][GRID - 1] = shade(g[y][GRID - 1], -28); }
    const r = rng(hashSeed("cactus-spines"));
    for (let i = 0; i < 14; i++) {
      const x = 1 + Math.floor(r() * 14), y = Math.floor(r() * GRID);
      g[y][x] = "#d8e8b0";
    }
    return g;
  }
  function cactusTop() {
    const g = noiseFill("#568c38", "cactus-top", 12);
    for (let x = 0; x < GRID; x++) { g[0][x] = shade(g[0][x], -22); g[GRID - 1][x] = shade(g[0][x], -22); }
    for (let y = 0; y < GRID; y++) { g[y][0] = shade(g[y][0], -22); g[y][GRID - 1] = shade(g[y][GRID - 1], -22); }
    return g;
  }
  function sandstone() {
    const g = noiseFill("#dcd0a0", "sandstone", 10);
    for (let y = 0; y < GRID; y++) {
      const band = y < 3 || y > 12 ? -22 : y > 6 && y < 9 ? -10 : 0;
      for (let x = 0; x < GRID; x++) g[y][x] = shade(g[y][x], band);
    }
    return g;
  }
  function bedrock() {
    const g = empty();
    const r = rng(hashSeed("bedrock"));
    for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
      const v = r();
      g[y][x] = v < 0.3 ? "#1a1a1a" : v < 0.6 ? "#333333" : v < 0.85 ? "#4d4d4d" : "#666666";
    }
    return g;
  }

  /* ---------- fissures de destruction ---------- */
  /**
   * Progression de fissure : 0 (intact) → 9 (bloc sur le point de céder).
   * Les traits grandissent de façon cumulative d'une étape à l'autre.
   */
  function destroyStage(stage) {
    const g = empty();
    if (stage <= 0) return g;
    const r = rng(hashSeed("crack-" + stage));
    const branches = 2 + stage;
    for (let b = 0; b < branches; b++) {
      let x = 2 + Math.floor(r() * (GRID - 4));
      let y = 2 + Math.floor(r() * (GRID - 4));
      const steps = 4 + Math.floor(r() * 8);
      let dx = r() < 0.5 ? 1 : -1, dy = r() < 0.5 ? 1 : -1;
      for (let s = 0; s < steps; s++) {
        if (x >= 0 && x < GRID && y >= 0 && y < GRID) g[y][x] = "rgba(12,12,12,0.92)";
        if (r() < 0.55) x += dx; else y += dy;
        if (r() < 0.16) { dx = r() < 0.5 ? 1 : -1; dy = r() < 0.5 ? 1 : -1; }
        if (x < 0 || x >= GRID || y < 0 || y >= GRID) break;
      }
    }
    // assombrissement progressif des pixels déjà fissurés
    if (stage >= 6) {
      for (let i = 0; i < stage - 4; i++) {
        const x = Math.floor(r() * GRID), y = Math.floor(r() * GRID);
        g[y][x] = "rgba(20,20,20,0.55)";
      }
    }
    return g;
  }

  /* ---------- items (fond transparent) ---------- */
  function torchItem() {
    const g = empty();
    for (let y = 8; y < 14; y++) { g[y][8] = "#6b4a24"; g[y][7] = "#5a3e1d"; }
    g[5][8] = "#ffd24a"; g[4][8] = "#ff9b2a"; g[3][8] = "#ff7b1a";
    g[4][7] = "#ffb83a"; g[4][9] = "#ffae2e"; g[5][7] = "#ffcf3a"; g[5][9] = "#ffcf3a";
    g[3][7] = "#ffd24a";
    return g;
  }
  function appleItem() {
    const g = empty();
    for (let y = 4; y < 13; y++) for (let x = 4; x < 12; x++) {
      const dx = x - 8, dy = y - 8;
      if (dx * dx + dy * dy <= 16) g[y][x] = shade("#e23b2e", ((x + y) % 2 ? 10 : -6));
    }
    g[5][6] = "#ff8a7a"; g[5][7] = "#ff8a7a";
    g[3][8] = "#5a3a1c"; g[2][8] = "#5a3a1c";
    g[3][10] = "#3fae3f"; g[3][11] = "#3fae3f";
    return g;
  }
  function swordItem() {
    const g = empty();
    const b = "#7fe9ff";
    for (let y = 1; y < 8; y++) { g[y][6] = shade(b, -20); g[y][7] = b; g[y][8] = shade(b, 30); }
    g[0][7] = shade(b, 44);
    for (let x = 5; x < 10; x++) g[8][x] = x === 5 || x === 9 ? "#9a9a9a" : "#c4c4c4";
    for (let y = 9; y < 13; y++) g[y][7] = "#6b4a24";
    g[13][7] = "#caa84a";
    return g;
  }
  function pickaxeItem() {
    const g = empty();
    const b = "#7fe9ff";
    for (let x = 3; x < 13; x++) { g[4][x] = b; g[5][x] = shade(b, -20); }
    g[3][6] = b; g[3][7] = b; g[3][9] = b; g[3][10] = b;
    for (let y = 6; y < 14; y++) { g[y][7] = "#6b4a24"; g[y][8] = shade("#6b4a24", -10); }
    return g;
  }
  function bookItem() {
    const g = empty();
    for (let y = 3; y < 13; y++) for (let x = 4; x < 12; x++) g[y][x] = "#caa15a";
    for (let y = 3; y < 13; y++) { g[y][4] = "#7a5a2a"; g[y][11] = "#7a5a2a"; }
    for (let x = 4; x < 12; x++) { g[3][x] = "#7a5a2a"; g[12][x] = "#7a5a2a"; }
    for (let y = 3; y < 13; y++) g[y][7] = "#5a3f1c";
    return g;
  }
  function breadItem() {
    const g = empty();
    for (let y = 4; y < 12; y++) for (let x = 3; x < 13; x++) {
      const dx = x - 8, dy = y - 8;
      if ((dx * dx) / 16 + (dy * dy) / 9 <= 1) g[y][x] = shade("#c98b3a", ((x + y) % 2 ? 8 : -6));
    }
    return g;
  }
  function stickItem() {
    const g = empty();
    for (let y = 3; y < 14; y++) { g[y][7] = "#6b4a24"; g[y][8] = shade("#6b4a24", -12); }
    return g;
  }
  function diamondItem() {
    const g = empty();
    const c = "#5fe0d0";
    for (let y = 3; y < 13; y++) for (let x = 3; x < 13; x++) {
      const dx = x - 8, dy = y - 8;
      if (Math.abs(dx) + Math.abs(dy) <= 7 && dy < 5) g[y][x] = shade(c, ((x + y) % 2 ? 10 : -8));
    }
    g[6][8] = shade(c, 42); g[7][8] = shade(c, 42);
    return g;
  }

  /* ---------- cœurs & nourriture (pixel art) ---------- */
  function pixelArt(rows, map) {
    const h = rows.length, w = rows[0].length;
    const g = Array.from({ length: h }, () => Array(w).fill(null));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const ch = rows[y][x];
      if (ch !== "." && ch !== " ") g[y][x] = map[ch];
    }
    return g;
  }
  function pixelToSVG(grid, size) {
    size = size || 18;
    const cell = size / grid[0].length;
    let rects = "";
    for (let y = 0; y < grid.length; y++) for (let x = 0; x < grid[y].length; x++) {
      const c = grid[y][x];
      if (c == null) continue;
      rects += `<rect x="${(x * cell).toFixed(2)}" y="${(y * cell).toFixed(2)}" width="${cell.toFixed(2)}" height="${cell.toFixed(2)}" fill="${c}"/>`;
    }
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${(size / grid[0].length * grid.length).toFixed(1)}" viewBox="0 0 ${grid[0].length} ${grid.length}" shape-rendering="crispEdges">${rects}</svg>`;
    return "data:image/svg+xml;utf8," + encodeURIComponent(svg);
  }
  function rowsToGrid(rows) {
    return rows.map(row => Array.from(row, ch => (ch !== "." && ch !== " ") ? true : null));
  }
  function withOutline(src, fill, outline) {
    const h = src.length, w = src[0].length;
    const g = src.map(r => r.map(c => c ? fill : null));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (src[y][x] != null) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) {
        const ny = y + dy, nx = x + dx;
        if (ny >= 0 && ny < h && nx >= 0 && nx < w && src[ny][nx] != null) near = true;
      }
      if (near) g[y][x] = outline;
    }
    return g;
  }
  function highlight(src, g, light) {
    for (let y = 0; y < src.length; y++) for (let x = 0; x < src[y].length; x++) {
      if (src[y][x] != null && (y === 0 || src[y - 1][x] == null) && (x === 0 || src[y][x - 1] == null)) g[y][x] = light;
    }
    return g;
  }

  const HEART = [
    ".XX.XX.",
    "XXXXXXX",
    "XXXXXXX",
    "XXXXXXX",
    ".XXXXX.",
    "..XXX..",
    "...X..."
  ];
  const HEART_HALF = [
    ".XX....",
    "XXX....",
    "XXX....",
    "XXX....",
    ".XX....",
    "..X....",
    "......."
  ];
  const FOOD = [
    "..XXXX..",
    ".XXXXXX.",
    "XXXXXXX.",
    ".XXXXXX.",
    "..XXXX..",
    "..XXXX..",
    "...XX...",
    "...XX...",
    "........"
  ];
  const FOOD_HALF = [
    "..XXX...",
    ".XXXXX..",
    "XXXXXX..",
    ".XXXXX..",
    "..XXX...",
    "..XXX...",
    "...XX...",
    "...XX...",
    "........"
  ];

  function makeHearts() {
    const hg = rowsToGrid(HEART);
    const full = withOutline(hg, "#ff2f2f", "#7a0000");
    highlight(hg, full, "#ff8a8a");
    const hhg = rowsToGrid(HEART_HALF);
    const half = withOutline(hhg, "#ff2f2f", "#7a0000");
    highlight(hhg, half, "#ff8a8a");
    const empty = withOutline(hg, "#3a3a3a", "#1a1a1a");
    return { full: pixelToSVG(full, 18), half: pixelToSVG(half, 18), empty: pixelToSVG(empty, 18) };
  }
  function makeFood() {
    const fg = rowsToGrid(FOOD);
    const full = withOutline(fg, "#a86a33", "#3a2410");
    highlight(fg, full, "#caa15a");
    const fhg = rowsToGrid(FOOD_HALF);
    const half = withOutline(fhg, "#a86a33", "#3a2410");
    highlight(fhg, half, "#caa15a");
    // os blanc (bas de la cuisse)
    for (let y = 6; y < fg.length; y++) for (let x = 0; x < fg[y].length; x++) if (fg[y][x]) full[y][x] = "#e8e8e8";
    for (let y = 6; y < fhg.length; y++) for (let x = 0; x < fhg[y].length; x++) if (fhg[y][x]) half[y][x] = "#e8e8e8";
    const empty = withOutline(fg, "#3a3a3a", "#1a1a1a");
    return { full: pixelToSVG(full, 18), half: pixelToSVG(half, 18), empty: pixelToSVG(empty, 18) };
  }

  /* ---------- panorama du menu ---------- */
  function makePanorama() {
    const W = 320, H = 180;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" shape-rendering="crispEdges">`;
    // ciel : dégradé simulé par bandes (aucune dépendance aux defs SVG)
    const skyTop = [47, 111, 208], skyMid = [126, 192, 238], skyBot = [200, 233, 247];
    const bands = 18, bandH = 140 / bands;
    for (let i = 0; i < bands; i++) {
      const t = i / (bands - 1);
      const c = t < 0.55
        ? skyTop.map((v, k) => Math.round(v + (skyMid[k] - v) * (t / 0.55)))
        : skyMid.map((v, k) => Math.round(v + (skyBot[k] - v) * ((t - 0.55) / 0.45)));
      s += `<rect x="0" y="${(i * bandH).toFixed(1)}" width="${W}" height="${(bandH + 0.6).toFixed(1)}" fill="rgb(${c[0]},${c[1]},${c[2]})"/>`;
    }
    // soleil (carré, comme dans Minecraft)
    s += `<rect x="38" y="26" width="26" height="26" fill="#fff3c4"/>`;
    s += `<rect x="35" y="29" width="32" height="20" fill="#fff3c4" opacity="0.55"/>`;
    // nuages pixel
    const rc = rng(hashSeed("clouds"));
    for (let i = 0; i < 9; i++) {
      const cx = Math.round(rc() * W), cy = Math.round(rc() * 58 + 6), w = Math.round(20 + rc() * 34), h = 8;
      s += `<rect x="${cx}" y="${cy}" width="${w}" height="${h}" fill="#ffffff" opacity="0.92"/>`;
      s += `<rect x="${cx + 8}" y="${cy - 6}" width="${Math.max(8, w - 16)}" height="${h}" fill="#ffffff" opacity="0.92"/>`;
      s += `<rect x="${cx + 4}" y="${cy + h}" width="${Math.max(6, w - 10)}" height="4" fill="#d8e9f5" opacity="0.8"/>`;
    }
    // montagnes lointaines
    function ridge(baseY, color, seed, amp, step) {
      let path = `M0 ${H} L0 ${baseY}`; const r = rng(hashSeed(seed)); let x = 0;
      while (x <= W) { const y = baseY - Math.round(r() * amp); path += ` L${x} ${y}`; x += step; }
      path += ` L${W} ${H} Z`; return `<path d="${path}" fill="${color}"/>`;
    }
    s += ridge(112, "#6d8fb5", "m1", 26, 20);
    s += ridge(120, "#5a7ea6", "m2", 18, 16);
    s += ridge(128, "#4c8a32", "h1", 16, 14);
    // plan d'eau
    s += `<rect x="196" y="132" width="112" height="14" fill="#3f7fd0"/>`;
    s += `<rect x="200" y="134" width="40" height="3" fill="#6fa8e8"/>`;
    s += `<rect x="252" y="139" width="46" height="3" fill="#6fa8e8"/>`;
    // sol
    s += `<rect x="0" y="140" width="${W}" height="${H - 140}" fill="#6abe30"/>`;
    s += `<rect x="0" y="150" width="${W}" height="${H - 150}" fill="#7a5536"/>`;
    const ng = rng(hashSeed("ground"));
    for (let i = 0; i < 520; i++) {
      const x = Math.floor(ng() * W), y = 140 + Math.floor(ng() * (H - 140));
      const col = y < 150 ? (ng() < 0.5 ? "#5fae2c" : "#74c63a") : (ng() < 0.5 ? "#6b4a2c" : "#866043");
      s += `<rect x="${x}" y="${y}" width="2" height="2" fill="${col}"/>`;
    }
    // arbres
    function tree(tx, scale) {
      const w = Math.round(22 * scale), h = Math.round(22 * scale);
      const trunk = Math.max(3, Math.round(4 * scale));
      const baseY = 141;
      s += `<rect x="${tx}" y="${baseY - 32 * scale}" width="${trunk}" height="${32 * scale}" fill="#5a3f23"/>`;
      s += `<rect x="${tx - Math.round(w / 2)}" y="${baseY - 32 * scale - h + 4}" width="${w}" height="${h}" fill="#3f8f2c"/>`;
      s += `<rect x="${tx - Math.round(w / 2) + 3}" y="${baseY - 32 * scale - h}" width="${Math.round(w * 0.6)}" height="${Math.round(h * 0.5)}" fill="#4ca336"/>`;
    }
    tree(40, 1.2); tree(96, 1); tree(158, 1.35); tree(214, 0.9); tree(262, 1.15); tree(300, 0.8);
    // buissons
    s += `<rect x="70" y="132" width="14" height="9" fill="#3f8f2c"/>`;
    s += `<rect x="184" y="133" width="12" height="8" fill="#4ca336"/>`;
    s += `<rect x="282" y="131" width="13" height="9" fill="#3f8f2c"/>`;
    s += `</svg>`;
    return "data:image/svg+xml;utf8," + encodeURIComponent(s);
  }

  /* ---------- assemblage ---------- */
  const builders = {
    grass, dirt: () => noiseFill("#7a5536", "dirt", 18), stone: () => noiseFill("#8a8a8a", "stone", 10),
    sand: () => noiseFill("#dbd09a", "sand", 12), gravel: () => noiseFill("#8a8783", "gravel", 16),
    obsidian: () => noiseFill("#1b1030", "obs", 10), planks, log, log_top: logTop,
    grass_top: grassTop, cobblestone, glass, tnt,
    crafting_table: craftingTable, furnace, chest, bookshelf, leaves, water,
    diamond_ore: () => ore("#36e0c8", "dore"), coal_ore: () => ore("#2c2c2c", "core"),
    iron_ore: () => ore("#d9d2c4", "iore"), gold_ore: () => ore("#f2d544", "gore"),
    redstone_ore: () => ore("#e23b3b", "rore"),
    torch: torchItem, apple: appleItem, sword: swordItem, pickaxe: pickaxeItem,
    book: bookItem, bread: breadItem, stick: stickItem, diamond: diamondItem,
    // matériaux du monde
    snow_top: snowTop, snow_side: snowSide,
    short_grass: shortGrass,
    flower_red: () => flower("#e23b3b", "#f2d544", "flower-red"),
    flower_yellow: () => flower("#f2d544", "#c98b1f", "flower-yellow"),
    flower_blue: () => flower("#4a7de0", "#e8e8b0", "flower-blue"),
    birch_log: birchLog, birch_leaves: birchLeaves,
    spruce_log: spruceLog, spruce_leaves: spruceLeaves,
    cactus, cactus_top: cactusTop, sandstone, bedrock,
  };

  /* étapes de destruction (0 → 9) */
  for (let stage = 0; stage < 10; stage++) {
    builders["destroy_" + stage] = () => destroyStage(stage);
  }

  const T = {};
  for (const key in builders) T[key] = gridToSVG(builders[key](), 64);

  window.MC = {
    textures: T,
    hearts: makeHearts(),
    food: makeFood(),
    panorama: makePanorama()
  };
})();
