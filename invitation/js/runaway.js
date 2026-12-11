/* =============================================================================
   BOUTON « NON » FUGITIF  🙈
   -----------------------------------------------------------------------------
   • Souris : le bouton détecte l'approche (rayon de sécurité) et s'échappe
     avant qu'on puisse cliquer dessus.
   • Tactile : il glisse dès qu'un doigt s'approche; un appui maintenu finit
     par le faire capituler.
   • Il reste toujours dans la zone visible, sans jamais recouvrir le OUI.
   • Déplacements animés par transform (fluide, sans reflow).
   ========================================================================== */
(function () {
  "use strict";

  const INV = (window.INVITATION = window.INVITATION || {});
  const config = window.INVITATION_CONFIG || {};

  const yesBtn = document.getElementById("yes-btn");
  const noBtn = document.getElementById("no-btn");
  const actionsRow = document.querySelector(".letter-actions__row");
  const whisper = document.getElementById("letter-whisper");
  const teaseEl = document.getElementById("tease");

  if (!noBtn || !yesBtn) return;

  const messages =
    Array.isArray(config.noMessages) && config.noMessages.length
      ? config.noMessages
      : ["T'es sûre ? 🙈", "Réfléchis encore…", "Le OUI a l'air plus doux ❤️"];

  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  /* Petites humeurs qui accompagnent chaque message */
  const EMOJIS = ["1f648", "1f60f", "1f60e", "1f605", "2728", "1f970", "1f97a", "1f440", "1f643", "2764"];

  function emojiHTML(code, cls = "emoji emoji--inline") {
    return `<img class="${cls}" src="assets/emoji/${code}.svg" alt="" draggable="false" />`;
  }

  function renderMessage(index, target) {
    if (!target) return;
    const text = messages[index % messages.length];
    const emoji = EMOJIS[index % EMOJIS.length];
    target.innerHTML = `${text.replace(/</g, "&lt;")}&nbsp;${emojiHTML(emoji)}`;
  }

  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ------------------------------- ÉTAT ------------------------------- */
  const S = {
    active: false,
    caught: false,
    el: null,
    slot: null,
    w: 132,
    h: 52,
    home: { x: 0, y: 0 }, // position d'origine (pour les transitions CSS ciblées)
    x: 0,
    y: 0,
    box: { x0: 0, x1: 0, y0: 0, y1: 0 },
    pointer: { x: -999, y: -999 },
    hops: 0,
    msgIndex: 0,
    engaged: false,
    lastMove: 0,
    lastDodgeAt: 0,
    lastProximityCheck: 0,
    lastHoverDodge: 0,
    downAt: 0,
    teaseTimer: 0,
    timers: [],
    actionsRect: null,
    yesRect: null,
  };

  function after(ms, fn) {
    const id = setTimeout(fn, ms);
    S.timers.push(id);
    return id;
  }

  /* ------------------------------ MESURES ------------------------------ */
  function measureYes() {
    const r = yesBtn.getBoundingClientRect();
    S.yesRect = r.width ? r : null;
    if (actionsRow) {
      const a = actionsRow.getBoundingClientRect();
      S.actionsRect = a.width ? a : null;
    }
  }

  function computeBox() {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const pad = 10;
    let top = pad;
    let bottom = vh - pad;

    // Zone d'action de la lettre : on y préfère les sauts (ça reste sous le doigt)
    // mais on ne veut jamais frôler la barre du lecteur audio.
    const player = document.getElementById("music-player");
    if (player && !player.hidden) {
      const pr = player.getBoundingClientRect();
      if (pr.width && pr.bottom > bottom - 60) bottom = Math.min(bottom, pr.top - 6);
    }

    // Ne jamais recouvrir le bouton OUI
    const r = S.yesRect;
    if (r) {
      const gap = 10;
      const below = r.bottom + gap;
      const above = r.top - gap;
      if (bottom - below >= 48) top = Math.max(top, below);
      else if (above - top >= 48) bottom = Math.min(bottom, above);
    }

    const x0 = pad;
    const x1 = vw - pad;
    return {
      x0,
      x1,
      y0: top,
      y1: bottom,
    };
  }

  /* ---------------------------- RENDU (TRANSFORM) ------------------------ */
  function place() {
    if (!S.el) return;
    // L'élément est ancré en (0,0) : le transform donne directement sa position écran.
    const rot = clamp((S.x - S.home.x) * 0.035, -8, 8);
    const tf = `translate3d(${S.x.toFixed(2)}px, ${S.y.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`;
    S.el.style.setProperty("--no-tf", tf);
    S.el.style.transform = tf;
  }

  function glide() {
    if (!S.el) return;
    S.el.classList.add("is-running");
    // petit frémissement, sans casser le transform
    S.el.classList.remove("is-nudged");
    void S.el.offsetWidth;
    S.el.classList.add("is-nudged");
    setTimeout(() => S.el && S.el.classList.remove("is-nudged"), 520);
  }

  /* ------------------------------ LOGIQUE ------------------------------- */
  function isFree(x, y) {
    const b = S.box;
    if (x < b.x0 || x + S.w > b.x1 || y < b.y0 || y + S.h > b.y1) return false;
    const r = S.yesRect;
    if (r) {
      const pad = 12;
      const overlap = !(
        x + S.w < r.left - pad ||
        x > r.right + pad ||
        y + S.h < r.top - pad ||
        y > r.bottom + pad
      );
      if (overlap) return false;
    }
    return true;
  }

  function chooseTarget(px, py) {
    const b = S.box;
    const maxX = Math.max(b.x0, b.x1 - S.w);
    const maxY = Math.max(b.y0, b.y1 - S.h);
    if (maxX <= b.x0 || maxY <= b.y0) return null;

    const minJump = Math.max(S.w, S.h) * (S.hops === 0 ? 0.5 : 0.32);
    const minJump2 = minJump * minJump;
    const actions = S.actionsRect;

    let best = null;
    let bestScore = -Infinity;

    for (let i = 0; i < 28; i++) {
      const x = rand(b.x0, maxX);
      const y = rand(b.y0, maxY);
      if (!isFree(x, y)) continue;
      const cx = x + S.w / 2;
      const cy = y + S.h / 2;
      const d2 = (cx - px) ** 2 + (cy - py) ** 2;
      if (d2 < minJump2) continue;

      let score = Math.sqrt(d2);
      if (actions) {
        const near =
          cx > actions.left - 40 &&
          cx < actions.right + 40 &&
          cy > actions.top - 30 &&
          cy < actions.bottom + 80;
        if (near) score += 120;
      }
      const edge = Math.min(x - b.x0, maxX - x, y - b.y0, maxY - y);
      score += Math.min(edge, 70) * 0.5;
      score += rand(0, 55);
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }

    if (!best) {
      const ring = Math.max(S.w, S.h) * 0.9;
      const cands = [
        [px + ring, py],
        [px - ring, py],
        [px, py + ring],
        [px, py - ring],
        [px + ring, py + ring],
        [px - ring, py + ring],
        [px + ring, py - ring],
        [px - ring, py - ring],
        [b.x0, b.y0],
        [maxX, b.y0],
        [b.x0, maxY],
        [maxX, maxY],
      ];
      for (const [cx, cy] of cands) {
        const x = clamp(cx - S.w / 2, b.x0, maxX);
        const y = clamp(cy - S.h / 2, b.y0, maxY);
        if (isFree(x, y)) {
          best = { x, y };
          break;
        }
      }
    }

    return best;
  }

  function canDodge() {
    const now = performance.now();
    if (now - S.lastDodgeAt < 300) return false;
    S.lastDodgeAt = now;
    return true;
  }

  function dodge(px, py, { silent = false, feedback = true } = {}) {
    if (!S.active || S.caught) return false;
    if (!canDodge()) return false;
    measureYes();
    S.box = computeBox();
    S.x = clamp(S.x, S.box.x0, S.box.x1 - S.w);
    S.y = clamp(S.y, S.box.y0, S.box.y1 - S.h);

    const dest = chooseTarget(px, py);
    if (!dest) return false;

    S.hops++;
    S.engaged = true;
    S.x = dest.x;
    S.y = dest.y;
    S.lastMove = performance.now();
    place();
    if (!silent) glide();
    if (feedback) feedbackFor(dest);
    return true;
  }

  function feedbackFor(dest) {
    // sur téléphone : petit message qui apparaît près du bouton
    if (!finePointer.matches && S.hops % 2 === 1) {
      showTease(S.msgIndex + 1, dest.x + S.w / 2, dest.y + S.h / 2);
    }
    S.msgIndex++;
    if (S.engaged) renderMessage(S.msgIndex, whisper);
  }

  function showTease(index, cx, cy) {
    if (!teaseEl) return;
    const halfW = Math.min(140, window.innerWidth * 0.36) + 10;
    const x = clamp(cx, halfW, window.innerWidth - halfW);
    const y = clamp(cy, 70, window.innerHeight - 70);
    renderMessage(index, teaseEl);
    teaseEl.style.left = `${x}px`;
    teaseEl.style.top = `${y}px`;
    teaseEl.classList.add("is-visible");
    clearTimeout(S.teaseTimer);
    S.teaseTimer = setTimeout(() => teaseEl.classList.remove("is-visible"), 1600);
  }

  /* ------------------------------ ÉVÉNEMENTS ---------------------------- */
  function onPointerMoveWindow(e) {
    if (!S.active || S.caught) return;
    if (e.pointerType === "touch") return;
    S.pointer.x = e.clientX;
    S.pointer.y = e.clientY;
    if (S.el) S.el.classList.remove("is-running");

    const now = performance.now();
    if (now - S.lastProximityCheck < 26) return;
    S.lastProximityCheck = now;

    const cx = S.x + S.w / 2;
    const cy = S.y + S.h / 2;
    const dx = Math.max(Math.abs(e.clientX - cx) - S.w / 2, 0);
    const dy = Math.max(Math.abs(e.clientY - cy) - S.h / 2, 0);
    const dist = Math.hypot(dx, dy);
    const radius = finePointer.matches ? 118 : 70;

    if (dist < radius && now - S.lastMove > 130) {
      dodge(e.clientX, e.clientY);
    }
  }

  function onTouchNear(e) {
    if (!S.active || S.caught) return;
    const t = e.touches && e.touches[0];
    if (!t) return;
    const now = performance.now();
    if (now - S.lastMove < 150) return;
    const cx = S.x + S.w / 2;
    const cy = S.y + S.h / 2;
    const reach = Math.max(S.w, S.h) / 2 + 58;
    if (Math.hypot(t.clientX - cx, t.clientY - cy) < reach) {
      dodge(t.clientX, t.clientY);
    }
  }

  function onElPointerEnter(e) {
    if (!S.active || S.caught) return;
    if (e.pointerType === "touch") return;
    const now = performance.now();
    if (now - S.lastHoverDodge < 260) return;
    S.lastHoverDodge = now;
    // le curseur entre dans le bouton : fuite immédiate
    dodge(S.pointer.x, S.pointer.y, { feedback: false });
  }

  function onElPointerDown(e) {
    if (!S.active || S.caught) return;
    S.downAt = performance.now();
    e.preventDefault();
    // Après une vraie course-poursuite, il finit par se laisser attraper (avec le sourire)
    if (S.hops >= 10) {
      offerYes();
      return;
    }
    dodge(e.clientX, e.clientY);
  }

  function onElTouchStart(e) {
    if (!S.active || S.caught) return;
    if (S.hops >= 10) {
      offerYes();
      return;
    }
    const t = e.touches && e.touches[0];
    if (t) dodge(t.clientX, t.clientY);
  }

  function onTouchMoveWindow(e) {
    if (!S.active || S.caught) return;
    const t = e.touches && e.touches[0];
    if (t) onTouchNear(e);
  }

  function onElClick(e) {
    e.preventDefault();
    e.stopPropagation();
    if (!S.active || S.caught) return;
    const now = performance.now();
    if (now - S.downAt < 420) {
      // clic rapide : il esquivait déjà, on l'aide à fuir une fois de plus
      dodge(e.clientX + rand(-50, 50), e.clientY + rand(-50, 50), { silent: true });
      return;
    }
    // appui maintenu : après quelques tentatives, le NON capitule
    if (S.hops >= 5) offerYes();
    else dodge(e.clientX, e.clientY);
  }

  /* ------------------------- CAPITULATION DU NON ------------------------ */
  function offerYes() {
    if (S.caught) return;
    S.caught = true;
    const msg = config.noCaughtMessage || "Oups… ce bouton est cassé. Essayons le OUI ?";
    if (whisper) whisper.innerHTML = `${msg.replace(/</g, "&lt;")}&nbsp;${emojiHTML("1f970")}`;
    if (teaseEl) teaseEl.classList.remove("is-visible");

    const el = S.el;
    if (el) {
      el.classList.add("is-poof");
      after(650, () => el.remove());
    }
    S.el = null;
    yesBtn.classList.add("is-inviting");
    after(1600, () => yesBtn.classList.remove("is-inviting"));
  }

  /* --------------------------- INITIALISATION --------------------------- */
  function createElement(w, h) {
    const el = document.createElement("button");
    el.type = "button";
    el.className = "runaway-no is-running";
    el.setAttribute("aria-label", "NON — ce bouton est un peu timide");
    el.textContent = noBtn.textContent.trim();
    // on retrouve l'emoji du message d'origine (s'il y en a un) pour le clone
    const sourceEmoji = document.querySelector("#no-btn .emoji");
    if (sourceEmoji) {
      const img = document.createElement("img");
      img.className = "emoji emoji--btn";
      img.src = sourceEmoji.getAttribute("src");
      img.alt = "";
      img.draggable = false;
      el.appendChild(document.createTextNode(" "));
      el.appendChild(img);
    }

    el.addEventListener("pointerenter", onElPointerEnter);
    el.addEventListener("pointerdown", onElPointerDown);
    el.addEventListener("touchstart", onElTouchStart, { passive: true });
    el.addEventListener("click", onElClick);
    el.addEventListener("toggle", () => {});
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        if (S.hops >= 5) offerYes();
        else dodge(window.innerWidth / 2, window.innerHeight / 2);
      }
    });

    el.style.width = `${w}px`;
    el.style.height = `${h}px`;
    el.style.minWidth = "0px";
    el.style.minHeight = "0px";
    el.style.padding = "0 18px";
    el.style.left = "0px";
    el.style.top = "0px";
    el.style.boxSizing = "border-box";
    document.body.appendChild(el);
    return el;
  }

  function init() {
    if (S.active || S.el) return;

    // Mesurer le bouton d'origine avant de le retirer du flux
    measureYes();
    const rect = noBtn.getBoundingClientRect();
    const w = Math.round(rect.width) || 132;
    const h = Math.round(rect.height) || 52;
    const home = { x: rect.left, y: rect.top };

    // Garder le socle pour préserver l'alignement du OUI
    const slot = document.createElement("span");
    slot.className = "no-slot";
    slot.setAttribute("aria-hidden", "true");
    noBtn.replaceWith(slot);
    noBtn.classList.remove("btn", "btn--no");
    noBtn.setAttribute("tabindex", "-1");
    noBtn.setAttribute("aria-hidden", "true");

    S.slot = slot;
    S.w = w;
    S.h = h;
    S.home = home;
    S.x = home.x;
    S.y = home.y;

    // Position absolue initiale, calculée sur le socle (plus stable)
    const slotRect = slot.getBoundingClientRect();
    if (slotRect.width) {
      S.w = Math.round(slotRect.width) || w;
      S.home = { x: slotRect.left, y: slotRect.top };
      S.x = S.home.x;
      S.y = S.home.y;
    }

    S.el = createElement(S.w, S.h);
    measureYes();
    S.box = computeBox();
    place();

    S.active = true;
    after(260, () => S.el && S.el.classList.add("is-visible"));

    window.addEventListener("pointermove", onPointerMoveWindow, { passive: true });
    window.addEventListener("touchmove", onTouchMoveWindow, { passive: true });
    window.addEventListener("touchstart", onTouchNear, { passive: true });
    window.addEventListener("resize", onViewportChange, { passive: true });
    window.addEventListener("scroll", onViewportChange, { passive: true, capture: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", onViewportChange, { passive: true });
    }

    // La lettre continue de s'animer : on recale le socle plusieurs fois
    [140, 620, 1400].forEach((ms) =>
      after(ms, () => {
        if (!S.active || S.caught || !S.slot) return;
        const r = S.slot.getBoundingClientRect();
        if (!r.width) return;
        S.home = { x: r.left, y: r.top };
        measureYes();
        S.box = computeBox();
        S.x = clamp(S.x, S.box.x0, S.box.x1 - S.w);
        S.y = clamp(S.y, S.box.y0, S.box.y1 - S.h);
        // si le bouton n'a pas encore fui, il reste bien aligné
        if (S.hops === 0) {
          S.x = S.home.x;
          S.y = S.home.y;
        }
        place();
      })
    );
  }

  function onViewportChange() {
    if (!S.active || S.caught) return;
    measureYes();
    S.box = computeBox();
    if (S.slot) {
      const r = S.slot.getBoundingClientRect();
      if (r.width) S.home = { x: r.left, y: r.top };
    }
    S.x = clamp(S.x, S.box.x0, S.box.x1 - S.w);
    S.y = clamp(S.y, S.box.y0, S.box.y1 - S.h);
    if (S.hops === 0) {
      S.x = S.home.x;
      S.y = S.home.y;
    }
    place();
  }

  /* --------------------------- BRANCHEMENTS APP ------------------------- */
  document.addEventListener("invitation:letter-shown", () => {
    if (!S.active && !S.caught) init();
  });

  document.addEventListener("invitation:celebrate", () => {
    S.active = false;
    clearTimeout(S.teaseTimer);
    S.timers.forEach(clearTimeout);
    S.timers = [];
    if (S.el) {
      S.el.classList.add("is-poof");
      setTimeout(() => S.el && S.el.remove(), 600);
      S.el = null;
    }
    if (teaseEl) teaseEl.classList.remove("is-visible");
  });

  document.addEventListener("invitation:reset", () => {
    S.active = false;
    S.caught = false;
    S.hops = 0;
    S.msgIndex = 0;
    S.timers.forEach(clearTimeout);
    S.timers = [];
    if (S.el) S.el.remove();
    S.el = null;
  });

  INV.runaway = {
    init,
    refresh: onViewportChange,
    get active() {
      return S.active;
    },
    get caught() {
      return S.caught;
    },
    get hops() {
      return S.hops;
    },
    get element() {
      return S.el;
    },
    get home() {
      return S.home;
    },
  };
})();
