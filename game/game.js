/* ============================================================
   MATCHLY — Logique d'interface (navigation, HUD, inventaire)
   ============================================================ */
(function () {
  "use strict";
  const MC = window.MC;
  const T = MC.textures;
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  /* ---------------- état de l'inventaire ---------------- */
  const stack = (key, count) => ({ key, count });
  function buildState() {
    return {
      hotbar: [
        stack("grass", 64), stack("dirt", 64), stack("stone", 64), stack("cobblestone", 64),
        stack("planks", 64), stack("log", 64), stack("glass", 64), stack("crafting_table", 64), stack("torch", 64)
      ],
      storage: [
        stack("diamond_ore", 12), stack("coal_ore", 32), stack("iron_ore", 16), stack("gold_ore", 8),
        stack("redstone_ore", 24), stack("tnt", 8), stack("furnace", 4), stack("chest", 2), stack("bookshelf", 6),
        stack("sand", 64), stack("gravel", 64), stack("obsidian", 3), stack("apple", 5), stack("sword", 1),
        stack("pickaxe", 1), stack("book", 3), stack("bread", 4), stack("stick", 16), stack("diamond", 4),
        stack("dirt", 64), stack("planks", 32), stack("log", 21), stack("glass", 18), stack("torch", 40),
        stack("stone", 64), stack("cobblestone", 64), null, null, null
      ],
      armor: [null, null, null, null],
      offhand: stack("torch", 1),
      craft: [null, null, null, null],
      craftResult: null,
      selected: 0
    };
  }
  const state = buildState();

  const MAX = 64;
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

  /* ---------------- toast ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 1800);
  }

  /* ---------------- navigation entre écrans ---------------- */
  const baseScreens = ["screen-menu", "screen-game"];
  let backTarget = "screen-menu"; // où renvoie "Terminé"/"Retour"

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

  function startGame() { setBase("screen-game"); renderHotbar(); renderHearts(); toast("Bon jeu !"); }

  /* ---------------- rendu : HUD ---------------- */
  function itemEl(item) {
    if (!item) return null;
    const d = document.createElement("div");
    d.className = "item";
    d.style.backgroundImage = `url("${T[item.key]}")`;
    return d;
  }
  function renderHotbar() {
    const bar = $("#hotbar");
    bar.innerHTML = "";
    state.hotbar.forEach((item, i) => {
      const slot = document.createElement("div");
      slot.className = "slot" + (i === state.selected ? " selected" : "");
      slot.dataset.hot = i;
      const it = itemEl(item);
      if (it) slot.appendChild(it);
      if (item && item.count > 1) {
        const c = document.createElement("span");
        c.className = "count"; c.textContent = item.count;
        slot.appendChild(c);
      }
      slot.addEventListener("click", () => { state.selected = i; renderHotbar(); blip(500, 0.03); });
      bar.appendChild(slot);
    });
    $("#xpFill").style.width = "42%";
  }
  function renderHearts() {
    const wrap = $("#hearts"); wrap.innerHTML = "";
    const hp = 14; // sur 20
    for (let i = 0; i < 10; i++) {
      const img = document.createElement("img");
      img.src = i < Math.floor(hp / 2) ? MC.hearts.full : (i < hp / 2 ? MC.hearts.half : MC.hearts.empty);
      wrap.appendChild(img);
    }
    const food = $("#food"); food.innerHTML = "";
    const fp = 18; // sur 20
    for (let i = 0; i < 10; i++) {
      const img = document.createElement("img");
      img.src = i < Math.floor(fp / 2) ? MC.food.full : (i < fp / 2 ? MC.food.half : MC.food.empty);
      food.appendChild(img);
    }
  }

  /* ---------------- inventaire (glisser/déposer) ---------------- */
  let held = null;

  function getSlot(group, i) {
    switch (group) {
      case "armor": return state.armor[i];
      case "craft": return state.craft[i];
      case "result": return state.craftResult;
      case "storage": return state.storage[i];
      case "hotbar": return state.hotbar[i];
      case "offhand": return state.offhand;
    }
    return null;
  }
  function setSlot(group, i, v) {
    switch (group) {
      case "armor": state.armor[i] = v; break;
      case "craft": state.craft[i] = v; break;
      case "result": state.craftResult = v; break;
      case "storage": state.storage[i] = v; break;
      case "hotbar": state.hotbar[i] = v; break;
      case "offhand": state.offhand = v; break;
    }
  }

  function makeSlotEl(item, group, i, cls) {
    const slot = document.createElement("div");
    slot.className = "slot" + (cls ? " " + cls : "");
    const it = itemEl(item);
    if (it) slot.appendChild(it);
    if (item && item.count > 1) {
      const c = document.createElement("span");
      c.className = "count"; c.textContent = item.count;
      slot.appendChild(c);
    }
    slot.addEventListener("click", () => slotClick(group, i));
    return slot;
  }

  function slotClick(group, i) {
    const cur = getSlot(group, i);
    if (!held) {
      if (cur) { held = cur; setSlot(group, i, null); sndPlace(); renderInventory(); updateCursor(); }
      return;
    }
    if (!cur) { setSlot(group, i, held); held = null; sndPlace(); renderInventory(); updateCursor(); return; }
    if (cur.key === held.key) {
      const space = MAX - cur.count;
      const move = Math.min(space, held.count);
      cur.count += move; held.count -= move;
      if (held.count <= 0) held = null;
      sndPlace(); renderInventory(); updateCursor(); return;
    }
    // échange
    setSlot(group, i, held); held = cur; sndPlace(); renderInventory(); updateCursor();
  }

  function updateCursor() {
    const cur = $("#cursorItem");
    if (!held) { cur.style.display = "none"; return; }
    cur.style.display = "block";
    cur.style.backgroundImage = `url("${T[held.key]}")`;
    cur.innerHTML = held.count > 1 ? `<span class="count">${held.count}</span>` : "";
  }

  function renderInventory() {
    const armor = $("#invArmor"); armor.innerHTML = "";
    for (let i = 0; i < 4; i++) armor.appendChild(makeSlotEl(state.armor[i], "armor", i));

    const craft = $("#invCraft"); craft.innerHTML = "";
    for (let i = 0; i < 4; i++) craft.appendChild(makeSlotEl(state.craft[i], "craft", i));
    $("#invResult").innerHTML = "";
    $("#invResult").appendChild(makeSlotEl(state.craftResult, "result", 0));

    const storage = $("#invStorage"); storage.innerHTML = "";
    for (let i = 0; i < 27; i++) storage.appendChild(makeSlotEl(state.storage[i], "storage", i));

    const hot = $("#invHotbar"); hot.innerHTML = "";
    for (let i = 0; i < 9; i++) hot.appendChild(makeSlotEl(state.hotbar[i], "hotbar", i));

    const off = $("#invOffhand"); off.innerHTML = "";
    off.appendChild(makeSlotEl(state.offhand, "offhand", 0));
  }

  function openInventory() { renderInventory(); openOverlay("screen-inventory"); }
  function closeInventory() { if (held) { /* remettre ce qu'on porte dans le premier emplacement libre */ dropHeld(); } closeOverlay(); renderHotbar(); }
  function dropHeld() {
    if (!held) return;
    const targets = [state.hotbar, state.storage, state.armor, [state.offhand]];
    for (const arr of targets) {
      for (let i = 0; i < arr.length; i++) {
        if (!arr[i]) { arr[i] = held; held = null; return; }
      }
    }
    // tout est plein : on ignore (on garde en main)
  }

  /* ---------------- options ---------------- */
  const OPTIONS = [
    { key: "music", label: "Musique", type: "range", value: 70 },
    { key: "sound", label: "Sons", type: "range", value: 100 },
    { key: "brightness", label: "Luminosité", type: "range", value: 50 },
    { key: "fov", label: "Champ de vision", type: "range", value: 70 },
    { key: "sens", label: "Sensibilité souris", type: "range", value: 50 },
    { key: "fullscreen", label: "Plein écran", type: "toggle", value: false },
    { key: "third", label: "Vue à la 3ᵉ personne", type: "toggle", value: false },
    { key: "stereo", label: "Sons stéréo", type: "toggle", value: true }
  ];
  function renderOptions() {
    const list = $("#optionsList"); list.innerHTML = "";
    OPTIONS.forEach((opt, idx) => {
      const row = document.createElement("div");
      row.className = "opt-row";
      const label = document.createElement("span");
      label.className = "opt-label"; label.textContent = opt.label;
      row.appendChild(label);
      if (opt.type === "range") {
        const range = document.createElement("input");
        range.type = "range"; range.min = 0; range.max = 100; range.value = opt.value;
        range.className = "opt-range";
        const val = document.createElement("span");
        val.className = "opt-value"; val.textContent = opt.value + "%";
        range.addEventListener("input", () => { opt.value = +range.value; val.textContent = opt.value + "%"; blip(440 + opt.value * 3, 0.02); });
        row.appendChild(range); row.appendChild(val);
      } else {
        const btn = document.createElement("button");
        btn.className = "mc-btn opt-toggle" + (opt.value ? " on" : "");
        btn.textContent = opt.value ? "Activé" : "Désactivé";
        btn.addEventListener("click", () => {
          opt.value = !opt.value;
          btn.classList.toggle("on", opt.value);
          btn.textContent = opt.value ? "Activé" : "Désactivé";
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
      case "quit-title": held = null; setBase("screen-menu"); toast("Partie sauvegardée"); break;
      case "back": closeOverlay(); break;
      case "refresh": renderServers(); toast("Serveurs actualisés"); break;
      case "add-server": toast("Ajout de serveur (démo)"); break;
    }
  });

  /* clic en dehors d'un panneau -> fermeture */
  $$(".screen.overlay").forEach((overlay) => {
    overlay.addEventListener("click", (e) => {
      if (e.target !== overlay) return;
      if (overlay.id === "screen-inventory") closeInventory();
      else if (overlay.id === "screen-pause") closeOverlay();
      else closeOverlay();
    });
  });

  /* effet sonore au survol des boutons */
  document.addEventListener("mouseover", (e) => {
    const b = e.target.closest(".mc-btn, .server-row, .lang-button");
    if (b && !b.dataset.hovered) { b.dataset.hovered = "1"; sndHover(); setTimeout(() => delete b.dataset.hovered, 60); }
  });

  /* ---------------- clavier / molette ---------------- */
  document.addEventListener("keydown", (e) => {
    const invOpen = $("#screen-inventory").classList.contains("active");
    const pauseOpen = $("#screen-pause").classList.contains("active");
    const gameActive = $("#screen-game").classList.contains("active");

    if (e.key === "Escape") {
      if (invOpen) closeInventory();
      else if (pauseOpen) closeOverlay();
      else if (gameActive) openOverlay("screen-pause", "screen-game");
      return;
    }
    if (!gameActive) return;

    if (e.key === "e" || e.key === "E") {
      if (invOpen) closeInventory(); else if (!pauseOpen) openInventory();
      return;
    }
    if (pauseOpen) return;
    if (e.key >= "1" && e.key <= "9") {
      state.selected = +e.key - 1; renderHotbar(); blip(500, 0.03);
    }
  });

  document.querySelector(".hotbar")?.addEventListener("wheel", (e) => {
    if (!$("#screen-game").classList.contains("active")) return;
    e.preventDefault();
    state.selected = (state.selected + (e.deltaY > 0 ? 1 : -1) + 9) % 9;
    renderHotbar(); blip(480, 0.02);
  }, { passive: false });

  /* curseur d'objet qui suit la souris (et le doigt) dans l'inventaire */
  document.addEventListener("mousemove", (e) => moveCursorTo(e.clientX, e.clientY));
  document.addEventListener("touchmove", (e) => {
    if (!held) return;
    const t = e.touches[0];
    if (t) moveCursorTo(t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });

  function moveCursorTo(x, y) {
    const cur = $("#cursorItem");
    if (cur.style.display === "block") { cur.style.left = x + "px"; cur.style.top = y + "px"; }
  }

  /* ---------- tactile : balayage de la barre d'actions ---------- */
  let swipeStartX = null;
  const hotbarEl = $("#hotbar");
  hotbarEl.addEventListener("touchstart", (e) => {
    swipeStartX = e.touches[0] ? e.touches[0].clientX : null;
  }, { passive: true });
  hotbarEl.addEventListener("touchend", (e) => {
    if (swipeStartX == null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - swipeStartX;
    swipeStartX = null;
    if (Math.abs(dx) > 24) {
      state.selected = (state.selected + (dx < 0 ? 1 : -1) + 9) % 9;
      renderHotbar();
      blip(480, 0.02);
    }
  }, { passive: true });

  /* ---------- plein écran ---------- */
  function toggleFullscreen() {
    const el = document.documentElement;
    const d = window.document;
    if (!d.fullscreenElement && !d.webkitFullscreenElement) {
      (el.requestFullscreen || el.webkitRequestFullscreen || function () {}).call(el);
    } else {
      (d.exitFullscreen || d.webkitExitFullscreen || function () {}).call(d);
    }
  }
  $("#fsButton").addEventListener("click", (e) => { e.stopPropagation(); toggleFullscreen(); blip(600, 0.05); });

  /* ---------- ajustement des panneaux à l'écran ---------- */
  function fitPanels() {
    $$(".inv-window, .dialog").forEach((panel) => {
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
    renderHotbar(); renderHearts();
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
