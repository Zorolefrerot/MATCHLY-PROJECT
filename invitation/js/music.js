/* =============================================================================
   MUSIQUE — lecteur discret avec Play / Pause et volume
   La lecture démarre à la première interaction (règle des navigateurs).
   ========================================================================== */
(function () {
  "use strict";

  const INV = (window.INVITATION = window.INVITATION || {});
  const config = (window.INVITATION_CONFIG || {}).music || {};

  const audio = document.getElementById("music-audio");
  const player = document.getElementById("music-player");
  const toggleBtn = document.getElementById("music-toggle");
  const muteBtn = document.getElementById("music-mute");
  const volume = document.getElementById("music-volume");
  const titleEl = document.getElementById("music-title");

  const state = {
    available: !!audio,
    started: false, // au moins une lecture lancée par l'utilisateur
    userPaused: false,
    lastVolume: 0.55,
  };

  const initialVolume = Math.min(1, Math.max(0, Number(config.volume) || 0.55));

  function setState(name) {
    if (player) player.dataset.state = name;
  }

  function setPressed(button, pressed) {
    if (button) button.setAttribute("aria-pressed", pressed ? "true" : "false");
  }

  function refreshUI() {
    const playing = state.available && !audio.paused && !audio.ended;
    setState(playing ? "playing" : "paused");
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-label", playing ? "Mettre la musique en pause" : "Démarrer la musique");
      setPressed(toggleBtn, playing);
    }
    const muted = audio ? audio.muted || audio.volume === 0 : true;
    if (player) player.dataset.muted = muted ? "true" : "false";
    if (muteBtn) {
      muteBtn.setAttribute("aria-label", muted ? "Réactiver le son" : "Couper le son");
      setPressed(muteBtn, muted);
    }
    if (volume && document.activeElement !== volume) {
      volume.value = String(Math.round((audio.muted ? 0 : audio.volume) * 100));
    }
  }

  function nudgePlayer() {
    if (!player) return;
    player.classList.remove("is-nudge");
    // force le redémarrage de l'animation
    void player.offsetWidth;
    player.classList.add("is-nudge");
    setTimeout(() => player.classList.remove("is-nudge"), 700);
  }

  const music = {
    get available() {
      return state.available;
    },
    get playing() {
      return state.available && !audio.paused && !audio.ended;
    },
    get started() {
      return state.started;
    },
    get userPaused() {
      return state.userPaused;
    },

    /** Lance la musique si l'utilisateur ne l'a pas mise en pause lui-même. */
    async autoStart() {
      if (!state.available || state.started || state.userPaused) return false;
      return this.play({ gentle: true });
    },

    async play({ gentle = false } = {}) {
      if (!state.available) return false;
      try {
        audio.muted = false;
        if (audio.volume === 0) audio.volume = state.lastVolume;
        await audio.play();
        state.started = true;
        state.userPaused = false;
        refreshUI();
        return true;
      } catch (error) {
        // Autoplay bloqué : on laisse l'utilisateur cliquer sur le lecteur.
        state.started = false;
        refreshUI();
        if (gentle) nudgePlayer();
        return false;
      }
    },

    pause() {
      if (!state.available) return;
      audio.pause();
      state.userPaused = true;
      refreshUI();
    },

    toggle() {
      if (!state.available) return;
      if (audio.paused) this.play();
      else this.pause();
    },

    setVolume(value) {
      if (!state.available) return;
      const v = Math.min(1, Math.max(0, value));
      audio.volume = v;
      if (v > 0) {
        state.lastVolume = v;
        audio.muted = false;
      } else {
        audio.muted = true;
      }
      refreshUI();
    },

    toggleMute() {
      if (!state.available) return;
      if (audio.muted || audio.volume === 0) {
        audio.muted = false;
        if (audio.volume === 0) audio.volume = state.lastVolume || 0.5;
      } else {
        state.lastVolume = audio.volume || state.lastVolume;
        audio.muted = true;
      }
      refreshUI();
    },

    /** Baisse doucement le son (utilisé pendant l'explosion de cœurs) */
    duck(ms = 1200) {
      if (!state.available || audio.paused) return;
      const from = audio.volume;
      const to = Math.max(0.08, from * 0.45);
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, (now - start) / ms);
        audio.volume = from + (to - from) * t;
        if (t < 1) requestAnimationFrame(step);
        else
          setTimeout(() => {
            const back = performance.now();
            const restore = (n) => {
              const k = Math.min(1, (n - back) / (ms * 1.6));
              audio.volume = to + (from - to) * k;
              if (k < 1) requestAnimationFrame(restore);
              else refreshUI();
            };
            requestAnimationFrame(restore);
          }, 500);
      };
      requestAnimationFrame(step);
    },
  };

  /* ---------------------------- Branchements ---------------------------- */
  if (audio) {
    audio.volume = initialVolume;
    state.lastVolume = initialVolume;
    audio.addEventListener("play", refreshUI);
    audio.addEventListener("pause", refreshUI);
    audio.addEventListener("volumechange", refreshUI);
    audio.addEventListener("ended", refreshUI);
    audio.addEventListener("error", () => {
      state.available = false;
      if (player) player.hidden = true;
    });

    if (titleEl) {
      titleEl.textContent = config.title || "Notre petite mélodie";
      if (config.subtitle) titleEl.title = `${config.title || ""} — ${config.subtitle}`;
    }
    if (volume) volume.value = String(Math.round(initialVolume * 100));
  } else if (player) {
    player.hidden = true;
  }

  toggleBtn &&
    toggleBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      music.toggle();
    });
  muteBtn &&
    muteBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      music.toggleMute();
    });
  volume &&
    volume.addEventListener("input", () => {
      music.setVolume(Number(volume.value) / 100);
    });

  refreshUI();
  INV.music = music;
})();
