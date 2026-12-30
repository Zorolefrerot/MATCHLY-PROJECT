/* =============================================================================
   APPLICATION — orchestration des scènes, de l'enveloppe et de la célébration
   ========================================================================== */
(function () {
  "use strict";

  const INV = (window.INVITATION = window.INVITATION || {});
  const config = window.INVITATION_CONFIG || {};
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");

  /* ------------------------------- DOM -------------------------------- */
  const body = document.body;
  const sceneIntro = document.getElementById("scene-intro");
  const sceneLetter = document.getElementById("scene-letter");
  const sceneCelebrate = document.getElementById("scene-celebrate");
  const intro = document.querySelector(".intro");
  const introTitle = document.getElementById("intro_title");
  const envelope = document.getElementById("envelope");
  const letterSheet = document.getElementById("letter-sheet");
  const letterScroll = document.getElementById("letter-scroll");
  const letterActions = document.getElementById("letter-actions");
  const yesBtn = document.getElementById("yes-btn");
  const whisper = document.getElementById("letter-whisper");
  const celebrate = document.querySelector(".celebrate");
  const dateValue = document.getElementById("date-value");
  const placeValue = document.getElementById("place-value");
  const timeValue = document.getElementById("time-value");
  const dateNote = document.getElementById("date-note");
  const calendarBtn = document.getElementById("calendar-btn");
  const mapsBtn = document.getElementById("maps-btn");
  const replayBtn = document.getElementById("replay-btn");
  const hello = document.querySelector(".letter__hello");
  const cursorGlow = document.getElementById("cursor-glow");

  const state = {
    view: "intro",
    opening: false,
    letterShown: false,
    celebrating: false,
    eventDate: null,
  };

  const timers = [];
  const later = (ms, fn) => {
    const id = setTimeout(fn, ms);
    timers.push(id);
    return id;
  };

  /* ---------------------------- DONNÉES ---------------------------- */
  const MONTHS = [
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
  ];

  function resolveDate() {
    const cfg = config.date || {};
    const day = Number(cfg.day) || 11;
    const month = Math.min(12, Math.max(1, Number(cfg.month) || 1));
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (Number(cfg.year) > 0) {
      return new Date(Number(cfg.year), month - 1, day);
    }
    let date = new Date(now.getFullYear(), month - 1, day);
    if (date < today) date = new Date(now.getFullYear() + 1, month - 1, day);
    return date;
  }

  function parseTime(value) {
    const match = String(value || "").match(/(\d{1,2})\s*(?:[h:.]\s*(\d{0,2}))?/);
    const hours = match ? Math.min(23, Math.max(0, Number(match[1]))) : 13;
    const minutes = match && match[2] ? Math.min(59, Math.max(0, Number(match[2]))) : 0;
    return { hours, minutes };
  }

  function pad2(n) {
    return String(n).padStart(2, "0");
  }

  function formatDateLong(date) {
    return `${date.getDate()} ${MONTHS[date.getMonth()]}`;
  }

  function formatICSDate(date, time) {
    return `${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}T${pad2(
      time.hours
    )}${pad2(time.minutes)}00`;
  }

  function escapeICS(text) {
    return String(text)
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r?\n/g, "\\n");
  }

  /* ---------------------------- INITIALISATION ---------------------------- */
  function init() {
    body.dataset.view = "intro";
    sceneIntro.setAttribute("aria-hidden", "false");
    sceneLetter.setAttribute("aria-hidden", "true");
    sceneCelebrate.setAttribute("aria-hidden", "true");

    // Prénom éventuel
    if (config.to && hello) {
      hello.innerHTML = `Coucou ${escapeHTML(
        config.to
      )}&nbsp;! <img class="emoji emoji--hello" src="assets/emoji/2764.svg" alt="" draggable="false" />`;
    }
    if (config.to && introTitle) {
      introTitle.textContent = `${config.to}, tu as reçu une petite surprise…`;
    }

    state.eventDate = resolveDate();
    hydrateDateCard();

    if (!INV.music || !INV.music.available) {
      const note = document.querySelector(".intro__music-note");
      if (note) note.hidden = true;
    }

    // Démarre l'ambiance
    requestAnimationFrame(() => {
      INV.effects && INV.effects.startAmbient();
    });

    bindGlobalInteractions();
    bindEnvelope();
    bindLetter();
    bindCelebrate();
    observeLetterScroll();
    ensureLightContrast();

    if (replayBtn && config.allowReplay === false) replayBtn.hidden = true;
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, (c) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function hydrateDateCard() {
    const date = state.eventDate;
    const time = parseTime(config.time);
    const timeLabel = config.time || `${pad2(time.hours)}h${pad2(time.minutes)}`;

    if (dateValue) dateValue.textContent = `${date.getDate()} ${MONTHS[date.getMonth()]}`;
    if (placeValue) placeValue.textContent = config.place || "Premier Mall";
    if (timeValue) timeValue.textContent = timeLabel;
    if (dateNote) {
      const year = date.getFullYear();
      const now = new Date();
      dateNote.textContent =
        year !== now.getFullYear() ? `À confirmer ensemble · ${year}` : "Date à confirmer ensemble";
    }
    if (mapsBtn) {
      const query = encodeURIComponent(config.placeQuery || config.place || "Premier Mall, Kinshasa");
      mapsBtn.href = `https://www.google.com/maps/search/?api=1&query=${query}`;
    }
    if (calendarBtn) {
      calendarBtn.setAttribute("aria-label", "Télécharger le rendez-vous dans mon agenda");
    }
  }

  /* ----------------------------- INTERACTIONS GLOBALES ----------------------------- */
  function bindGlobalInteractions() {
    // Musique : démarre au premier geste, conformément aux règles navigateurs
    const startMusic = () => {
      if (INV.music && !INV.music.playing && !INV.music.userPaused) {
        INV.music.autoStart();
      }
    };
    ["pointerdown", "keydown", "touchstart"].forEach((type) => {
      window.addEventListener(type, startMusic, { once: true, passive: true, capture: true });
    });

    if (finePointer.matches) {
      body.classList.add("has-pointer");
      let glowX = 0;
      let glowY = 0;
      let rafGlow = 0;
      window.addEventListener(
        "pointermove",
        (e) => {
          if (!cursorGlow) return;
          glowX = e.clientX;
          glowY = e.clientY;
          if (rafGlow) return;
          rafGlow = requestAnimationFrame(() => {
            rafGlow = 0;
            cursorGlow.style.transform = `translate3d(${glowX}px, ${glowY}px, 0)`;
          });
        },
        { passive: true }
      );
    }

    // Repas de mise en page : évite les débordements sur rotation
    window.addEventListener(
      "resize",
      () => {
        INV.runaway && INV.runaway.active && INV.runaway.refresh();
      },
      { passive: true }
    );
    if (window.visualViewport) {
      window.visualViewport.addEventListener(
        "resize",
        () => {
          INV.runaway && INV.runaway.active && INV.runaway.refresh();
        },
        { passive: true }
      );
    }
  }

  /* ------------------------------ ENVELOPPE ------------------------------ */
  function bindEnvelope() {
    if (!envelope) return;

    const activate = (event) => {
      if (event) event.preventDefault();
      if (state.opening) return;
      openEnvelope();
    };

    envelope.addEventListener("click", activate);

    // Petit tilt 3D quand le curseur passe sur l'enveloppe (desktop).
    if (finePointer.matches) {
      const wrap = envelope.closest(".envelope-wrap");
      wrap.addEventListener(
        "pointermove",
        (e) => {
          if (state.opening) return;
          const r = wrap.getBoundingClientRect();
          const px = (e.clientX - r.left) / r.width - 0.5;
          const py = (e.clientY - r.top) / r.height - 0.5;
          envelope.style.setProperty("--tilt-x", `${(-py * 10).toFixed(2)}px`);
          envelope.style.setProperty("--tilt-y", `${(px * 12).toFixed(2)}px`);
          envelope.style.setProperty("--tilt-rx", `${(-py * 6).toFixed(2)}deg`);
          envelope.style.setProperty("--tilt-ry", `${(px * 8).toFixed(2)}deg`);
        },
        { passive: true }
      );
      wrap.addEventListener("pointerleave", () => {
        envelope.style.setProperty("--tilt-x", "0px");
        envelope.style.setProperty("--tilt-y", "0px");
        envelope.style.setProperty("--tilt-rx", "0deg");
        envelope.style.setProperty("--tilt-ry", "0deg");
      });
    }
  }

  function openEnvelope() {
    state.opening = true;

    // Petite volée d'étincelles à l'instant où le sceau se détache
    const rect = envelope.getBoundingClientRect();
    later(reduceMotion.matches ? 120 : 220, () => {
      if (INV.effects && INV.effects.sparkleAt) {
        INV.effects.sparkleAt(rect.left + rect.width / 2, rect.top + rect.height * 0.5, 34);
      }
    });

    envelope.classList.add("is-opening");
    envelope.setAttribute("aria-expanded", "true");
    intro.classList.add("is-opening");

    later(reduceMotion.matches ? 350 : 980, () => {
      intro.classList.add("is-pushed");
    });

    later(reduceMotion.matches ? 650 : 1280, () => {
      goToLetter();
    });

    // Le bouton NON s'active dès que la lettre apparaît (pas d'attente)
    later(reduceMotion.matches ? 700 : 1350, () => {
      document.dispatchEvent(new CustomEvent("invitation:letter-shown"));
      state.letterShown = true;
      const slot = document.querySelector(".no-slot");
      if (slot) slot.classList.add("is-ready");
    });

    later(reduceMotion.matches ? 800 : 1700, () => {
      letterSheet.classList.add("is-revealed");
    });

    later(reduceMotion.matches ? 1000 : 2300, () => {
      revealLetterInteractions();
      const slot = document.querySelector(".no-slot");
      if (slot) slot.classList.add("is-ready");
    });

    // petite note : on baisse légèrement le volume pour la lecture
    if (INV.music && INV.music.playing) INV.music.duck(900);
  }

  function goToLetter() {
    sceneIntro.classList.remove("is-active");
    sceneIntro.setAttribute("aria-hidden", "true");
    sceneLetter.classList.add("is-active");
    sceneLetter.setAttribute("aria-hidden", "false");
    body.dataset.view = "letter";
    state.view = "letter";
    scrollLetterTop();
  }

  function revealLetterInteractions() {
    if (state.letterShown) return;
    state.letterShown = true;
    sceneLetter.classList.add("is-interactive");
    letterScroll && letterScroll.setAttribute("tabindex", "0");
  }

  function scrollLetterTop() {
    if (!letterScroll) return;
    letterScroll.scrollTop = 0;
    requestAnimationFrame(() => updateScrollCue());
  }

  function observeLetterScroll() {
    if (!letterScroll) return;
    const check = () => {
      const scrollable = letterScroll.scrollHeight > letterScroll.clientHeight + 6;
      letterScroll.classList.toggle("is-scrollable", scrollable);
      updateScrollCue();
    };
    letterScroll.addEventListener("scroll", updateScrollCue, { passive: true });
    // indice : au premier passage sur le message, on fait respirer la zone de réponse
    letterScroll.addEventListener(
      "pointerdown",
      () => {
        const actions = document.getElementById("letter-actions");
        if (!actions || actions.dataset.cued) return;
        actions.dataset.cued = "1";
        actions.classList.add("is-cued");
        setTimeout(() => actions.classList.remove("is-cued"), 1600);
      },
      { passive: true }
    );
    window.addEventListener("resize", check, { passive: true });
    if ("ResizeObserver" in window) {
      const ro = new ResizeObserver(check);
      ro.observe(letterScroll);
      if (letterSheet) ro.observe(letterSheet);
    }
    later(400, check);
    later(1600, check);
  }

  function updateScrollCue() {
    if (!letterScroll) return;
    const atBottom =
      letterScroll.scrollTop + letterScroll.clientHeight >= letterScroll.scrollHeight - 10;
    letterScroll.classList.toggle("is-at-bottom", atBottom);
  }

  /* ------------------------------- LETTRE ------------------------------- */
  function bindLetter() {
    yesBtn &&
      yesBtn.addEventListener("click", (e) => {
        if (state.celebrating) return;
        celebrateYes(e);
      });

    // Indice si la lettre défile : double-tap zone non interactive
    letterScroll &&
      letterScroll.addEventListener("keydown", (e) => {
        if (e.key === "ArrowDown" || e.key === "PageDown") return; // comportement natif
      });
  }

  function celebrateYes(event) {
    state.celebrating = true;
    const rect = yesBtn.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    yesBtn.classList.add("is-pressed");
    if (INV.effects) INV.effects.celebrate(cx, cy);
    if (INV.music) INV.music.duck(1500);

    if (whisper) {
      whisper.innerHTML =
        'Elle a dit OUI <img class="emoji emoji--inline" src="assets/emoji/2764.svg" alt="" draggable="false" />';
    }

    // Accessibilité : le bouton NON reprend vie avec son message taquin
    const noBtn = document.getElementById("no-btn");
    if (noBtn) {
      noBtn.hidden = false;
      noBtn.removeAttribute("tabindex");
      noBtn.removeAttribute("aria-hidden");
    }

    const delay = reduceMotion.matches ? 250 : 700;

    // Les cœurs passent derrière la carte de rendez-vous à la fin de l'explosion
    later(reduceMotion.matches ? 900 : 3400, () => {
      const fx = document.querySelector(".fx--confetti");
      if (fx) fx.classList.add("is-behind");
    });

    later(delay, () => {
      sceneLetter.classList.remove("is-active");
      sceneLetter.classList.remove("is-interactive");
      sceneLetter.setAttribute("aria-hidden", "true");
      sceneCelebrate.classList.add("is-active");
      sceneCelebrate.setAttribute("aria-hidden", "false");
      body.dataset.view = "celebrate";
      state.view = "celebrate";
      sceneCelebrate.scrollTop = 0;

      requestAnimationFrame(() => {
        celebrate.classList.add("is-shown");
        document.dispatchEvent(new CustomEvent("invitation:celebrate"));
      });
    });
  }

  /* ----------------------------- CÉLÉBRATION ----------------------------- */
  function bindCelebrate() {
    if (calendarBtn) {
      calendarBtn.addEventListener("click", downloadCalendar);
    }
    if (replayBtn) {
      replayBtn.addEventListener("click", () => {
        if (config.allowReplay === false) return;
        window.location.reload();
      });
    }
  }

  function downloadCalendar() {
    const date = state.eventDate || resolveDate();
    const start = parseTime(config.time);
    const end = new Date(date);
    end.setHours(start.hours, start.minutes + 0, 0, 0);
    const duration = Number(config.durationHours) > 0 ? Number(config.durationHours) : 3;
    const endDate = new Date(end.getTime() + duration * 3600 * 1000);

    const location = config.place || "Premier Mall";
    const summary = config.to ? `Rendez-vous avec ${config.to} ❤️` : "Notre rendez-vous ❤️";
    const description = [
      "Une invitation acceptée avec le cœur.",
      config.to ? `Avec ${config.to}.` : "",
      "Hâte de partager ce moment !",
    ]
      .filter(Boolean)
      .join(" ");

    const ics = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Une lettre pour toi//Invitation//FR",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      `UID:${Date.now()}-${Math.random().toString(36).slice(2)}@invitation`,
      `DTSTAMP:${formatICSDate(new Date(), { hours: new Date().getHours(), minutes: new Date().getMinutes() })}Z`,
      `DTSTART:${formatICSDate(date, start)}`,
      `DTEND:${formatICSDate(endDate, { hours: endDate.getHours(), minutes: endDate.getMinutes() })}`,
      `SUMMARY:${escapeICS(summary)}`,
      `LOCATION:${escapeICS(location)}`,
      `DESCRIPTION:${escapeICS(description)}`,
      "BEGIN:VALARM",
      "TRIGGER:-PT2H",
      "ACTION:DISPLAY",
      `DESCRIPTION:${escapeICS("C'est bientôt l'heure ❤️")}`,
      "END:VALARM",
      "END:VEVENT",
      "END:VCALENDAR",
    ].join("\r\n");

    try {
      const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "rendez-vous.ics";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);

      const original = calendarBtn.innerHTML;
      calendarBtn.innerHTML = '<span aria-hidden="true">✓</span> C\'est dans l\'agenda !';
      calendarBtn.classList.add("is-done");
      later(2600, () => {
        calendarBtn.innerHTML = original;
        calendarBtn.classList.remove("is-done");
      });
    } catch (error) {
      window.open(
        `https://www.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(
          summary
        )}&dates=${formatICSDate(date, start)}/${formatICSDate(endDate, {
          hours: endDate.getHours(),
          minutes: endDate.getMinutes(),
        })}&location=${encodeURIComponent(location)}`,
        "_blank"
      );
    }
  }

  /* ------------------------------ FINITIONS ------------------------------ */
  function ensureLightContrast() {
    // Les emojis ne doivent jamais être rendus en filigrane (iOS)
    document.querySelectorAll(".letter__emoji, .celebrate__emoji").forEach((el) => {
      el.style.webkitTextFillColor = "initial";
    });
  }

  /* ------------------------------- START ------------------------------- */
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  INV.app = {
    get view() {
      return state.view;
    },
    openEnvelope,
    celebrateYes,
  };
})();
