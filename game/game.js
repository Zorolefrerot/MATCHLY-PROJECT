/* ============================================================
   MATCHLY — Logique d'interface (navigation, pause, options)
   ------------------------------------------------------------
   Phase exploration : on remplace l'inventaire et la
   fabrication par des réglages utiles au monde 3D (qualité,
   distance d'affichage, champ de vision, sensibilité).
   ============================================================ */
(function () {
  "use strict";
  const MC = window.MC;
  const T = MC.textures;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------- état de la partie ---------------- */
  const state = {
    started: false,
    blocksBroken: 0,
    settings: {
      quality: "auto",
      renderDistance: 0,     // 0 = automatique (selon la qualité)
      autoQuality: true,
      fov: 72,
      sensitivity: 50,
      brightness: 50,
      fullscreen: false,
    },
  };

  /* Le moteur et la boucle de jeu dialogues avec l'interface ici. */
  window.MATCHLY_APP_STATE = {
    get state() { return state; },
    showToast(message) { toast(message); },
    playSound(kind) { sounds[kind] ? sounds[kind]() : sndClick(); },
    setMiningProgress(progress) {
      const bar = document.getElementById("miningBar");
      if (!bar) return;
      if (!progress) { bar.style.opacity = "0"; bar.style.setProperty("--mine", "0%"); return; }
      bar.style.opacity = "1";
      bar.style.setProperty("--mine", Math.round(progress * 100) + "%");
    },
    onBlockBroken() {
      state.blocksBroken++;
      const el = document.getElementById("exploreStats");
      if (el) el.dataset.broken = String(state.blocksBroken);
    },
    updateDebug(info) {
      const el = document.getElementById("debugInfo");
      if (!el) return;
      el.textContent =
        info.fps + " fps · " + info.chunks + " chunks · " +
        Math.round(info.triangles / 1000) + "k triangles\n" +
        "x " + info.x.toFixed(1) + "  y " + info.y.toFixed(1) + "  z " + info.z.toFixed(1);
    },
    applySettings() { applySettings(); },
  };

  const SPLASHES = [
    "Jeu de cave !", "100 % pur jus !", "Commence en minuscule",
    "Sans gluten !", "Pas de porcs blessés lors de la fabrication",
    "Édition Matchly", "Très divertissant", "Aussi essaie Matchly Dungeons !",
    "Lance-toi !", "Meilleur avec des amis"
  ];

  /* ---------------- audio (clic généré) ---------------- */
  let actx = null;
  function audio() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
    if (actx && actx.state === "suspended") actx.resume();
    return actx;
  }
  function blip(freq, dur, type) {
    const ctx = audio(); if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || "square"; o.frequency.value = freq;
    g.gain.setValueAtTime(0.06, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (dur || 0.06));
    o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + (dur || 0.06));
  }
  const sndHover = () => blip(520, 0.03, "square");
  const sndClick = () => { blip(680, 0.04, "square"); blip(420, 0.05, "square"); };
  const sndPlace = () => blip(300, 0.05, "triangle");
  const sndBreak = () => { blip(180, 0.09, "sawtooth"); blip(90, 0.12, "square"); };
  const sndJump = () => blip(520, 0.06, "triangle");
  const sndLand = () => blip(180, 0.07, "triangle");
  const sounds = { break: sndBreak, jump: sndJump, land: sndLand, place: sndPlace };

  /* ---------------- toast ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
  }

  /* ---------------- navigation entre écrans ---------------- */
  const baseScreens = ["screen-menu", "screen-game"];
  let backTarget = "screen-menu";

  function closeOverlays() { $$(".screen.overlay").forEach(s => s.classList.remove("active")); }
  function setBase(id) {
    baseScreens.forEach(s => $("#" + s).classList.toggle("active", s === id));
    closeOverlays();
  }
  function openOverlay(id, back) {
    if (back) backTarget = back;
    $("#" + id).classList.add("active");
    sndClick();
  }
  function closeOverlay() {
    closeOverlays();
    sndClick();
    if (backTarget && !$("#" + backTarget)) backTarget = "screen-menu";
  }

  function startGame() {
    setBase("screen-game");
    toast("Explore le monde");
    startWorld();
    document.dispatchEvent(new CustomEvent("matchly:game-start"));
  }

  /* Démarre le monde voxel (une seule fois). */
  let worldStarted = false;
  async function startWorld() {
    if (worldStarted) {
      window.MATCHLY_PLAY?.restart();
      return;
    }
    const canvas = document.getElementById("gameCanvas");
    if (!canvas) return;
    try {
      await window.MATCHLY_PLAY.init(canvas);
      worldStarted = true;
      state.started = true;
      applySettings();
    } catch (error) {
      console.error("[Matchly] Monde indisponible", error);
      const detail = error && error.message ? error.message : String(error);
      toast("Impossible de démarrer le monde 3D : " + detail.split("\n")[0]);
    }
  }

  /* ---------------- réglages ---------------- */

  /** Applique les réglages de l'utilisateur sur le moteur et le rendu. */
  function applySettings() {
    const play = window.MATCHLY_PLAY;
    const game = window.MATCHLY_GAME;
    if (!play || !game) return;
    const s = state.settings;

    if (s.quality !== "auto") {
      play.setQuality(s.quality);
    }
    if (s.renderDistance > 0) {
      play.setRenderDistance(s.renderDistance);
    }
    play.setAutoQuality(s.autoQuality);

    if (game.renderer) {
      game.renderer.fov = s.fov * Math.PI / 180;
      game.renderer.exposure = 0.7 + (s.brightness / 100) * 0.6;
    }
    if (game.engine) {
      game.engine.sensitivity = 0.0009 + (s.sensitivity / 100) * 0.0032;
    }
  }

  const OPTIONS = [
    { key: "quality", label: "Qualité graphique", type: "choice", value: "auto",
      choices: [["auto", "Automatique"], ["low", "Basse"], ["medium", "Moyenne"], ["high", "Élevée"]] },
    { key: "renderDistance", label: "Distance d'affichage", type: "range", min: 0, max: 10, value: 0, suffix: " (auto)" },
    { key: "autoQuality", label: "Qualité automatique", type: "toggle", value: true },
    { key: "fov", label: "Champ de vision", type: "range", min: 60, max: 100, value: 72, suffix: "°" },
    { key: "sensitivity", label: "Sensibilité du regard", type: "range", min: 10, max: 100, value: 50 },
    { key: "brightness", label: "Luminosité", type: "range", min: 0, max: 100, value: 50 },
    { key: "fullscreen", label: "Plein écran", type: "toggle", value: false },
  ];

  function renderOptions() {
    const list = $("#optionsList"); list.innerHTML = "";
    OPTIONS.forEach((opt) => {
      const row = document.createElement("div");
      row.className = "opt-row";
      const label = document.createElement("span");
      label.className = "opt-label"; label.textContent = opt.label;
      row.appendChild(label);

      if (opt.type === "range") {
        const range = document.createElement("input");
        range.type = "range";
        range.min = opt.min ?? 0;
        range.max = opt.max ?? 100;
        range.value = opt.value;
        range.className = "opt-range";
        const val = document.createElement("span");
        val.className = "opt-value";
        const suffix = opt.suffix === " (auto)" && opt.value > 0 ? "" : (opt.suffix || "");
        val.textContent = opt.value + suffix;
        range.addEventListener("input", () => {
          opt.value = +range.value;
          val.textContent = opt.value + suffix;
          state.settings[opt.key] = opt.value;
          applySettings();
          blip(440 + opt.value * 3, 0.02);
        });
        row.appendChild(range); row.appendChild(val);
      } else if (opt.type === "choice") {
        const wrap = document.createElement("div");
        wrap.className = "opt-choices";
        opt.choices.forEach(([value, text]) => {
          const btn = document.createElement("button");
          btn.className = "mc-btn opt-choice" + (opt.value === value ? " on" : "");
          btn.textContent = text;
          btn.addEventListener("click", () => {
            opt.value = value;
            state.settings[opt.key] = value;
            wrap.querySelectorAll(".opt-choice").forEach(b => b.classList.remove("on"));
            btn.classList.add("on");
            applySettings();
            blip(660, 0.05);
          });
          wrap.appendChild(btn);
        });
        row.appendChild(wrap);
      } else {
        const btn = document.createElement("button");
        btn.className = "mc-btn opt-toggle" + (opt.value ? " on" : "");
        btn.textContent = opt.value ? "Activé" : "Désactivé";
        btn.addEventListener("click", () => {
          opt.value = !opt.value;
          state.settings[opt.key] = opt.value;
          btn.classList.toggle("on", opt.value);
          btn.textContent = opt.value ? "Activé" : "Désactivé";
          if (opt.key === "fullscreen" && opt.value) toggleFullscreen();
          else applySettings();
          blip(opt.value ? 660 : 360, 0.05);
        });
        row.appendChild(btn);
      }
      list.appendChild(row);
    });
  }

  /* ---------------- multijoueur ---------------- */
  const SERVERS = [
    { name: "Matchly Survie", sub: "survie.matchly.fr", ping: 24, icon: "grass" },
    { name: "Matchly Créatif", sub: "creatif.matchly.fr", ping: 11, icon: "planks" },
    { name: "Matchly PvP", sub: "pvp.matchly.fr", ping: 58, icon: "redstone_ore" }
  ];
  function renderServers() {
    const list = $("#serverList"); list.innerHTML = "";
    SERVERS.forEach(s => {
      const row = document.createElement("div");
      row.className = "server-row";
      const icon = document.createElement("div");
      icon.className = "server-icon";
      icon.style.backgroundImage = `url("${T[s.icon]}")`;
      const meta = document.createElement("div");
      meta.className = "server-meta";
      meta.innerHTML = `<div class="server-name">${s.name}</div><div class="server-sub">${s.sub}</div>`;
      const ping = document.createElement("div");
      ping.className = "server-ping"; ping.textContent = s.ping + " ms";
      row.appendChild(icon); row.appendChild(meta); row.appendChild(ping);
      row.addEventListener("click", () => { toast("Connexion à " + s.name + "…"); setTimeout(() => { toast("Hors-ligne (démo)"); }, 1400); });
      list.appendChild(row);
    });
  }

  /* ---------------- actions (délégation) ---------------- */
  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const a = btn.dataset.action;
    audio();
    switch (a) {
      case "singleplayer": startGame(); break;
      case "multiplayer": renderServers(); openOverlay("screen-multiplayer", "screen-menu"); break;
      case "realms": toast("Realms bientôt disponible"); break;
      case "options": renderOptions(); openOverlay("screen-options", $("#screen-game").classList.contains("active") ? "screen-pause" : "screen-menu"); break;
      case "atelier":
        if (window.MATCHLY_CREATOR) { window.MATCHLY_CREATOR.open(); sndClick(); }
        else toast("L'Atelier n'est pas disponible");
        break;
      case "quit": toast("Au revoir ! À bientôt sur Matchly."); break;
      case "lang": toast("Langue : Français (démo)"); break;
      case "resume": closeOverlay(); break;
      case "quit-title": setBase("screen-menu"); toast("Monde quitté"); break;
      case "back": closeOverlay(); break;
      case "refresh": renderServers(); toast("Serveurs actualisés"); break;
      case "add-server": toast("Ajout de serveur (démo)"); break;
    }
  });

  /* clic en dehors d'un panneau -> fermeture */
  $$(".screen.overlay").forEach((overlay) => {
    overlay.addEventListener("click", (e) => {
      if (e.target !== overlay) return;
      closeOverlay();
      document.dispatchEvent(new CustomEvent("matchly:overlay", { detail: { open: false } }));
    });
  });

  /* effet sonore au survol des boutons */
  document.addEventListener("mouseover", (e) => {
    const b = e.target.closest(".mc-btn, .server-row, .lang-button");
    if (b && !b.dataset.hovered) { b.dataset.hovered = "1"; sndHover(); setTimeout(() => delete b.dataset.hovered, 60); }
  });

  /* ---------------- clavier ---------------- */
  document.addEventListener("keydown", (e) => {
    const pauseOpen = $("#screen-pause").classList.contains("active");
    const optionsOpen = $("#screen-options").classList.contains("active");
    const gameActive = $("#screen-game").classList.contains("active");

    if (e.key === "Escape") {
      if (optionsOpen) closeOverlay();
      else if (pauseOpen) closeOverlay();
      else if (gameActive) openOverlay("screen-pause", "screen-game");
      return;
    }
    if (!gameActive) return;
    // H masque l'interface
    if (e.key === "h" || e.key === "H") {
      const btn = $("#btnHideUi");
      if (btn) btn.click();
    }
  });

  /* ---------- plein écran + orientation paysage ---------- */
  function lockLandscape() {
    const screen = window.screen;
    if (!screen || !screen.orientation || typeof screen.orientation.lock !== "function") return;
    const modes = ["landscape", "landscape-primary", "landscape-secondary"];
    for (const mode of modes) {
      try { screen.orientation.lock(mode); return; } catch (e) { /* on essaie la suivante */ }
    }
  }

  function toggleFullscreen() {
    const el = window.document.documentElement;
    const d = window.document;
    if (!d.fullscreenElement && !d.webkitFullscreenElement) {
      const request = el.requestFullscreen || el.webkitRequestFullscreen;
      if (request) {
        const result = request.call(el, { navigationUI: "hide" });
        if (result && typeof result.then === "function") {
          result.then(() => setTimeout(lockLandscape, 120)).catch(() => {});
        } else {
          setTimeout(lockLandscape, 350);
        }
      }
    } else {
      const exit = d.exitFullscreen || d.webkitExitFullscreen;
      if (exit) exit.call(d);
    }
  }
  $("#fsButton").addEventListener("click", (e) => { e.stopPropagation(); toggleFullscreen(); blip(600, 0.05); });

  /* Sur mobile, le jeu se joue en paysage : on propose le plein écran
     dès que l'écran de jeu s'affiche. */
  function offerLandscape() {
    const coarse = typeof window.matchMedia === "function"
      ? window.matchMedia("(pointer: coarse)").matches
      : ("ontouchstart" in window);
    if (!coarse) return;
    if (window.innerWidth > window.innerHeight) return;
    const d = window.document;
    if (d.fullscreenElement || d.webkitFullscreenElement) return;
    toggleFullscreen();
  }
  window.addEventListener("matchly:game-start", offerLandscape);
  $("#rotateFullscreen")?.addEventListener("click", () => { toggleFullscreen(); blip(600, 0.05); });

  /* ---------- ajustement des panneaux à l'écran ---------- */
  function fitPanels() {
    $$(".dialog").forEach((panel) => {
      panel.style.transform = "";
      const r = panel.getBoundingClientRect();
      const maxW = window.innerWidth - 12;
      const maxH = window.innerHeight - 12;
      const s = Math.min(1, maxW / r.width, maxH / r.height);
      if (s < 1) {
        panel.style.transformOrigin = "center top";
        panel.style.transform = "scale(" + s.toFixed(3) + ")";
        panel.style.marginBottom = ((r.height * s - r.height) + "px");
      } else {
        panel.style.marginBottom = "";
      }
    });
  }
  window.addEventListener("resize", fitPanels);
  window.addEventListener("orientationchange", () => setTimeout(fitPanels, 250));
  const _openOverlay = openOverlay;
  openOverlay = function (id, back) { _openOverlay(id, back); setTimeout(fitPanels, 0); };

  /* ---------------- démarrage ---------------- */
  function init() {
    $("#panorama").style.backgroundImage = `url("${MC.panorama}")`;
    // splash rotatif
    const splash = $("#splash");
    let si = Math.floor(Math.random() * SPLASHES.length);
    setInterval(() => {
      si = (si + 1) % SPLASHES.length;
      splash.style.opacity = "0";
      setTimeout(() => { splash.textContent = SPLASHES[si]; splash.style.opacity = "1"; }, 250);
    }, 4200);
    splash.style.transition = "opacity 0.25s";
  }
  init();
})();
