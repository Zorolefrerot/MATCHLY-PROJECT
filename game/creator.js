/* ============================================================
   MATCHLY — Atelier : création et exécution d'applications
   ------------------------------------------------------------
   Le code écrit par le joueur n'est JAMAIS exécuté par le serveur.
   Il est injecté dans une iframe sandboxée (sandbox="allow-scripts")
   SANS "allow-same-origin" : l'iframe est donc dans une origine
   opaque, sans accès au localStorage, aux cookies ni au DOM du jeu.
   ============================================================ */
(function () {
  "use strict";
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const TOKEN_KEY = "matchly.token";
  const APPS_KEY = "matchly.apps";

  /* ---------------- jeton d'identité ---------------- */
  function token() {
    let value = localStorage.getItem(TOKEN_KEY);
    if (!value) {
      const bytes = new Uint8Array(24);
      (window.crypto || window.msCrypto).getRandomValues(bytes);
      value = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      localStorage.setItem(TOKEN_KEY, value);
    }
    return value;
  }

  /* ---------------- appels API ---------------- */
  /* Certains WebViews Android anciens n'ont pas fetch : on garde un repli XHR. */
  function request(path, options) {
    const opts = options || {};
    if (typeof window.fetch === "function") {
      return window.fetch(path, {
        ...opts,
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token(),
          ...(opts.headers || {}),
        },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
      }).then(async (response) => {
        const text = await response.text();
        let json = null;
        try { json = JSON.parse(text); } catch { json = null; }
        return { ok: response.ok, status: response.status, json };
      });
    }
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(opts.method || "GET", path, true);
      xhr.setRequestHeader("Content-Type", "application/json");
      xhr.setRequestHeader("Authorization", "Bearer " + token());
      xhr.onload = () => {
        let json = null;
        try { json = JSON.parse(xhr.responseText); } catch { json = null; }
        resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json });
      };
      xhr.onerror = () => reject(new Error("Le serveur est injoignable."));
      xhr.send(opts.body ? JSON.stringify(opts.body) : null);
    });
  }

  async function api(path, options = {}) {
    const { ok, status, json } = await request(path, options);
    if (!ok) {
      const error = new Error((json && json.error && json.error.message) || `Erreur ${status}`);
      error.status = status;
      throw error;
    }
    return json;
  }

  /* ---------------- état local ---------------- */
  function readApps() {
    try {
      const parsed = JSON.parse(localStorage.getItem(APPS_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  function writeApps(apps) {
    localStorage.setItem(APPS_KEY, JSON.stringify(apps.slice(0, 60)));
  }

  const EXAMPLES = {
    "horloge": {
      title: "Horloge parlante",
      icon: "redstone_ore",
      description: "Affiche l'heure du serveur dans une bulle au-dessus du PNJ.",
      code: [
        "// API disponible : matchly.say(), matchly.setBlock(), matchly.log()",
        "matchly.say('Bonjour ! Il est ' + matchly.time() + '.');",
        "matchly.log('Application chargée par ' + matchly.player);"
      ].join("\n")
    },
    "mineur": {
      title: "Mineur automatique",
      icon: "iron_ore",
      description: "Le PNJ mine le bloc le plus proche et le range dans son inventaire.",
      code: [
        "const cible = matchly.nearestBlock('coal_ore');",
        "if (cible) {",
        "  matchly.setBlock(cible.x, cible.y, cible.z, 'air');",
        "  matchly.give('coal_ore', 1);",
        "  matchly.say('J'ai trouvé du charbon !');",
        "}"
      ].join("\n")
    },
    "marchand": {
      title: "Marchand ambulant",
      icon: "chest",
      description: "Propose un échange : du fer contre un éclat de diamant.",
      code: [
        "matchly.trade([{ item: 'iron_ore', count: 3 }, { item: 'diamond', count: 1 }]);",
        "matchly.say('Trois minerais de fer contre un diamant, ça vous dit ?');"
      ].join("\n")
    }
  };

  /* ---------------- éditeur ---------------- */
  function buildEditor() {
    const section = document.createElement("section");
    section.id = "screen-atelier";
    section.className = "screen overlay";
    section.innerHTML = `
      <div class="atelier-window">
        <div class="atelier-head">
          <h2 class="panel-title">Atelier d'applications</h2>
          <button class="atelier-close" data-action="atelier-close" aria-label="Fermer">✕</button>
        </div>
        <div class="atelier-body">
          <div class="atelier-side">
            <div class="inv-section-label">Mes applications</div>
            <div class="atelier-list" id="atelierList"></div>
            <div class="inv-section-label">Exemples</div>
            <div class="atelier-examples" id="atelierExamples"></div>
          </div>
          <div class="atelier-main">
            <div class="atelier-fields">
              <label class="atelier-field">
                <span>Titre</span>
                <input type="text" id="atelierTitle" maxlength="60" placeholder="Ma super application" />
              </label>
              <label class="atelier-field">
                <span>Description</span>
                <input type="text" id="atelierDesc" maxlength="280" placeholder="À quoi ça sert ?" />
              </label>
            </div>
            <textarea id="atelierCode" spellcheck="false" placeholder="// Écris ton code JavaScript ici
// API : matchly.say(), matchly.setBlock(), matchly.give(), matchly.log()"></textarea>
            <div class="atelier-output" id="atelierOutput"><span class="atelier-out-empty">Aucune sortie</span></div>
            <div class="atelier-actions">
              <button class="mc-btn mc-btn-sm" data-action="atelier-run">Exécuter</button>
              <button class="mc-btn mc-btn-sm" data-action="atelier-save">Enregistrer</button>
              <button class="mc-btn mc-btn-sm" data-action="atelier-publish">Publier</button>
              <button class="mc-btn mc-btn-sm" data-action="atelier-delete">Supprimer</button>
            </div>
          </div>
        </div>
      </div>`;
    document.body.appendChild(section);

    // exemples
    const examples = $("#atelierExamples", section);
    Object.keys(EXAMPLES).forEach((key) => {
      const item = EXAMPLES[key];
      const button = document.createElement("button");
      button.className = "atelier-example";
      button.dataset.example = key;
      button.innerHTML = `<span class="atelier-example-icon" style="background-image:url('${MC.textures[item.icon]}')"></span><span>${item.title}</span>`;
      button.addEventListener("click", () => {
        $("#atelierTitle", section).value = item.title;
        $("#atelierDesc", section).value = item.description;
        $("#atelierCode", section).value = item.code;
        setOutput("Exemple chargé : " + item.title);
      });
      examples.appendChild(button);
    });

    return section;
  }

  function setOutput(text, isError) {
    const out = $("#atelierOutput");
    if (!out) return;
    out.innerHTML = "";
    const span = document.createElement("span");
    span.textContent = text;
    if (isError) span.className = "atelier-out-error";
    out.appendChild(span);
  }

  /* ---------------- liste ---------------- */
  function renderList(section) {
    const list = $("#atelierList", section);
    list.innerHTML = "";
    const apps = readApps();
    if (!apps.length) {
      const empty = document.createElement("div");
      empty.className = "atelier-empty";
      empty.textContent = "Aucune application. Crée la tienne !";
      list.appendChild(empty);
      return;
    }
    apps.forEach((app) => {
      const row = document.createElement("div");
      row.className = "atelier-row" + (app.id === currentId ? " current" : "");
      row.innerHTML = `
        <span class="atelier-row-icon" style="background-image:url('${MC.textures[app.icon] || MC.textures.crafting_table}')"></span>
        <span class="atelier-row-text">
          <span class="atelier-row-title">${escapeHtml(app.title)}</span>
          <span class="atelier-row-meta">${app.status === "published" ? "Publié" : "Brouillon"} · v${app.version || 1}</span>
        </span>`;
      row.addEventListener("click", () => selectApp(app.id, section));
      list.appendChild(row);
    });
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (c) => (
      { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]
    ));
  }

  let currentId = null;
  let currentServer = null;   // { id, version } quand l'app existe côté serveur

  async function selectApp(id, section) {
    currentId = id;
    const app = readApps().find((a) => a.id === id);
    if (!app) return;
    $("#atelierTitle", section).value = app.title;
    $("#atelierDesc", section).value = app.description || "";
    $("#atelierCode", section).value = app.code || "";
    currentServer = app.serverId ? { id: app.serverId, version: app.version || 1 } : null;
    setOutput(app.status === "published" ? "Application publiée." : "Brouillon chargé.");
    renderList(section);
  }

  /* ---------------- exécution sandboxée ---------------- */
  function runInSandbox(code, section) {
    const frameId = "atelierFrame";
    const old = document.getElementById(frameId);
    if (old) old.remove();

    const frame = document.createElement("iframe");
    frame.id = frameId;
    frame.className = "atelier-frame";
    frame.setAttribute("sandbox", "allow-scripts");
    frame.setAttribute("srcdoc", sandboxDocument(code));

    const output = $("#atelierOutput", section);
    const lines = [];
    let settled = false;

    const finish = (text, isError) => {
      if (settled) return;
      settled = true;
      setOutput(text, isError);
      window.setTimeout(() => { frame.remove(); }, 1200);
    };

    frame.addEventListener("load", () => {
      const win = frame.contentWindow;
      if (!win) return;
      win.addEventListener("message", (event) => {
        if (event.source !== win) return;
        const data = event.data;
        if (!data || typeof data !== "object") return;
        if (data.type === "log") {
          lines.push(String(data.message));
          setOutput(lines.join("\n"));
        } else if (data.type === "say") {
          lines.push("[PNJ] " + String(data.message));
          setOutput(lines.join("\n"));
          window.MATCHLY?.npcSay?.(String(data.message));
        } else if (data.type === "done") {
          finish(lines.length ? lines.join("\n") : "Exécution terminée.", false);
        } else if (data.type === "error") {
          finish(String(data.message || "Erreur"), true);
        }
      });
    });

    $("#atelierMainWrap", section)?.appendChild(frame);
    (section.querySelector(".atelier-main") || section).appendChild(frame);
  }

  function sandboxDocument(code) {
    const safeCode = String(code).replace(/<\/script>/gi, "<\\/script>");
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      html,body{margin:0;background:#1a1a1a;color:#ddd;font:12px monospace}
      #box{position:fixed;inset:0;display:flex;align-items:center;justify-content:center}
    </style></head><body><div id="box">…</div><script>
      const post = (payload) => parent.postMessage(payload, '*');
      const api = {
        say: (m) => post({ type: 'say', message: m }),
        log: (m) => post({ type: 'log', message: m }),
        give: (item, count) => post({ type: 'log', message: 'give ' + item + ' x' + (count||1) }),
        setBlock: (x, y, z, type) => post({ type: 'log', message: 'setBlock ' + x + ',' + y + ',' + z + ' = ' + type }),
        trade: (items) => post({ type: 'log', message: 'trade ' + JSON.stringify(items) }),
        nearestBlock: (type) => null,
        time: () => new Date().toLocaleTimeString('fr-FR'),
        player: 'Joueur'
      };
      const matchly = new Proxy(api, {
        get: (target, prop) => (prop in target ? target[prop] : undefined)
      });
      try {
        const fn = new Function('matchly', '"use strict";\\n' + ${JSON.stringify(safeCode)} + '\\n');
        fn(matchly);
        post({ type: 'done' });
      } catch (error) {
        post({ type: 'error', message: String(error && error.message || error) });
      }
    <\/script></body></html>`;
  }

  /* ---------------- actions ---------------- */
  async function saveApp(section, publish) {
    const title = $("#atelierTitle", section).value.trim();
    const description = $("#atelierDesc", section).value.trim();
    const code = $("#atelierCode", section).value;
    if (!title || !code.trim()) {
      setOutput("Le titre et le code sont obligatoires.", true);
      return;
    }
    const payload = { title, description, code, icon: "crafting_table", visibility: "public" };

    try {
      if (currentServer) {
        const result = await api("/api/apps/" + currentServer.id, { method: "PUT", body: payload });
        currentServer = { id: result.app.id, version: result.app.version };
        setOutput("Application mise à jour.");
        saveLocal({ id: currentId, title, description, code, status: "published", version: result.app.version, serverId: result.app.id });
      } else {
        const result = await api("/api/apps", { method: "POST", body: payload });
        currentServer = { id: result.app.id, version: result.app.version };
        currentId = result.app.id;
        setOutput("Application enregistrée.");
        saveLocal({ id: currentId, title, description, code, status: "draft", version: 1, serverId: result.app.id });
      }
      if (publish && currentServer) {
        const published = await api("/api/apps/" + currentServer.id + "/publish", { method: "POST" });
        currentServer.version = published.app.version;
        const apps = readApps();
        const found = apps.find((a) => a.id === currentId);
        if (found) { found.status = "published"; found.version = published.app.version; writeApps(apps); }
        setOutput("Application publiée !");
      }
      renderList(section);
    } catch (error) {
      setOutput(error.message || "Enregistrement impossible.", true);
    }
  }

  function saveLocal(app) {
    const apps = readApps();
    const index = apps.findIndex((a) => a.id === app.id);
    if (index >= 0) apps[index] = { ...apps[index], ...app };
    else apps.unshift(app);
    writeApps(apps);
  }

  function deleteApp(section) {
    if (!currentId) return;
    const apps = readApps().filter((a) => a.id !== currentId);
    writeApps(apps);
    if (currentServer) {
      api("/api/apps/" + currentServer.id, { method: "DELETE" }).catch(() => {});
    }
    currentId = null;
    currentServer = null;
    $("#atelierTitle", section).value = "";
    $("#atelierDesc", section).value = "";
    $("#atelierCode", section).value = "";
    setOutput("Application supprimée.");
    renderList(section);
  }

  /* ---------------- ouverture ---------------- */
  let section = null;

  function open() {
    if (!section) section = buildEditor();
    section.classList.add("active");
    renderList(section);
    setOutput("Écris ou charge un exemple, puis « Exécuter ».");
    document.addEventListener("click", handleAction);
  }

  function close() {
    section?.classList.remove("active");
    document.removeEventListener("click", handleAction);
  }

  function handleAction(event) {
    const trigger = event.target.closest("[data-action]");
    if (!trigger) return;
    const action = trigger.dataset.action;
    if (action === "atelier-close") { event.preventDefault(); close(); }
    else if (action === "atelier-run") { event.preventDefault(); runInSandbox($("#atelierCode", section).value, section); }
    else if (action === "atelier-save") { event.preventDefault(); saveApp(section, false); }
    else if (action === "atelier-publish") { event.preventDefault(); saveApp(section, true); }
    else if (action === "atelier-delete") { event.preventDefault(); deleteApp(section); }
  }

  window.MATCHLY_CREATOR = { open, close, token, api };
})();
