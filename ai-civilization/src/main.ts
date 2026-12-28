import "./style.css";
import { WorldView } from "./render/WorldView";
import {
  CLANS,
  RESOURCES,
  RESOURCE_LABELS,
  type Resource,
} from "./core/catalog";
import type { World, Command } from "./core/model";
import { totals, inventory } from "./core/economy";
import { loadSave, saveWorld } from "./core/storage";
import { icon } from "./ui/icons";

const app = document.querySelector<HTMLDivElement>("#app")!;
const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const fmt = (n: number) => Math.floor(n).toLocaleString("fr-FR");
const weatherNames = {
  clear: "Ciel dégagé",
  rain: "Pluie",
  storm: "Tempête",
  snow: "Neige",
  heat: "Canicule",
};
const roleNames = {
  wood: "Bûcheron",
  stone: "Carrier",
  food: "Cueilleur",
  water: "Porteur d’eau",
  builder: "Bâtisseur",
};
const phaseNames = {
  seek: "Choisit sa tâche",
  travel: "Se rend à la ressource",
  work: "Récolte",
  return: "Transporte vers la réserve",
  rest: "Se repose au village",
  supply: "Récupère les matériaux",
  deliver: "Livre le chantier",
  build: "Construit un abri",
};
let world: World | null = null,
  clan = 0,
  speed = 1,
  selected: string | null = null,
  modal: string | null = null,
  tab = "overview",
  filter = "",
  god = false,
  lastSequence = -1,
  ready = false,
  lastSaved = "Pas encore sauvegardé";
let saving: Promise<void> | null = null;
let view: WorldView | null = null;
let viewSeed: number | null = null;
const worker = new Worker(new URL("./core/worker.ts", import.meta.url), {
  type: "module",
});
const snapshotRequests = new Map<number, (w: World) => void>();
let requestId = 0;
app.innerHTML = `
 <div id="world" aria-label="Monde 3D interactif"></div>
 <div class="vignette"></div>
 <header class="topbar glass">
  <a class="brand" href="#" aria-label="Genesis, vue du monde">${icon("spark")}<div>GENESIS<span>AI CIVILIZATION</span></div><b>α 0.1</b></a>
  <div class="world-status"><span class="live-dot"></span> MONDE VIVANT <span class="divider"></span><span id="day">Jour 1</span><span class="seed">GRAINE 74821</span></div>
  <div class="top-actions"><button class="icon-button" data-action="help" title="Commandes et état du projet" aria-label="Aide">${icon("help")}</button><button class="button subtle save-button" data-action="save">${icon("save")}<span>Sauvegarder</span></button><button class="button god-button" data-action="god">${icon("spark")}<span>Mode Dieu</span></button></div>
 </header>
 <aside class="sidebar glass" id="sidebar">
  <div class="panel-heading"><div><span class="eyebrow">QUATRE DESTINÉES</span><h2>Civilisations <span>04</span></h2></div><button class="icon-button" data-action="overview" title="Vue d’ensemble" aria-label="Vue d’ensemble">${icon("globe")}</button></div>
  <div id="clan-cards"></div>
  <button class="inventory-link" data-action="inventory">${icon("box")}<div>Inventaire du monde<small>Stocks, flux & comparaison</small></div>${icon("arrow")}</button>
  <div class="sidebar-footer"><span class="live-dot"></span><span>Stratégies locales actives<small>Modèles ouverts : non connectés</small></span>${icon("help")}</div>
 </aside>
 <section class="world-title"><span class="eyebrow">L’ÈRE DES PREMIERS PAS</span><h1>Chaque monde a<br>son commencement.</h1><p>Observez. Laissez vivre. Façonnez l’histoire.</p></section>
 <div class="world-metrics glass" id="metrics"></div>
 <aside class="rightbar glass" id="rightbar">
  <div class="panel-heading"><div><span class="eyebrow">L’HISTOIRE S’ÉCRIT</span><h2>Chronique du monde</h2></div><span class="live-dot"></span></div>
  <div id="chronicle"></div>
  <div class="leader-note"><div>${icon("compass")}<span>CAP DE LA CIVILISATION</span></div><h3 id="leader-name"></h3><p id="leader-goal"></p><small>Décision opérationnelle · moteur local</small></div>
 </aside>
 <aside id="god-panel" class="god-panel glass" hidden></aside>
 <section id="person-panel" class="person-panel glass" hidden></section>
 <div class="map-caption">${icon("compass")}<span>TERRES ORIGINELLES<small id="region-name">Territoire geminien</small></span><span class="north">N ↑</span></div>
 <footer class="bottom-bar glass">
  <div class="camera-actions"><button class="icon-button mobile-clans" data-action="clans" title="Civilisations">${icon("flag")}</button><button class="button camera-button" data-action="overview">${icon("globe")}<span>Vue du monde</span></button><button class="icon-button" data-action="focus" title="Revenir au village sélectionné" aria-label="Revenir au village">${icon("compass")}</button><span class="control-hint">Glisser pour tourner · Molette pour zoomer</span></div>
  <div class="time-controls"><button class="play-toggle" data-action="pause" aria-label="Mettre en pause">${icon("pause")}</button><div class="speeds">${[1, 2, 5, 10].map((s) => `<button data-speed="${s}" class="${s === 1 ? "active" : ""}">${s}×</button>`).join("")}</div></div>
  <div class="climate"><span id="weather-icon">${icon("sun")}</span><div><strong id="world-hour">08:00</strong><small id="weather-label">Ciel dégagé</small></div><button class="icon-button" data-action="files" title="Sauvegardes et fichiers" aria-label="Sauvegardes et fichiers">${icon("save")}</button></div>
 </footer>
 <div class="save-status" id="save-status">Sauvegarde locale · Pause en votre absence</div>
 <div id="toast" role="status"></div><div id="modal-root"></div>
 <input id="import-file" type="file" accept=".json,application/json" hidden>
 <div id="loading"><div class="loading-mark">${icon("spark")}</div><h2>Un monde prend vie.</h2><p>Préparation des terres et de leurs 100 habitants…</p></div>
`;
const $ = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!;
function toast(text: string) {
  $("#toast").textContent = text;
  $("#toast").classList.add("visible");
  setTimeout(() => $("#toast").classList.remove("visible"), 4500);
}
try {
  view = new WorldView($("#world"), (id) => selectPerson(id));
} catch (e) {
  $("#loading").innerHTML =
    `<h2>Le rendu 3D n’a pas pu démarrer.</h2><p>Vérifiez que WebGL est activé dans votre navigateur.</p><button class="button" data-action="help">Détails du projet</button>`;
  console.error(e);
}
function send(command: Command) {
  worker.postMessage({ type: "command", command });
}
function snapshot(): Promise<World> {
  return new Promise((resolve, reject) => {
    const id = ++requestId;
    const timer = setTimeout(() => {
      snapshotRequests.delete(id);
      reject(new Error("Le moteur ne répond pas."));
    }, 15000);
    snapshotRequests.set(id, (w) => {
      clearTimeout(timer);
      resolve(w);
    });
    worker.postMessage({ type: "snapshot", request: id });
  });
}
async function save(silent = false) {
  if (!ready) return;
  if (saving) {
    await saving;
    if (silent) return;
  }
  const task = (async () => {
    try {
      const current = await snapshot();
      await saveWorld(current);
      lastSaved = `Sauvegardé à ${new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
      $("#save-status").textContent = `${lastSaved} · sur cet appareil`;
      if (!silent) toast("Monde sauvegardé sur cet appareil.");
    } catch {
      toast(
        "Échec de sauvegarde locale. Exportez un fichier pour protéger votre monde.",
      );
    }
  })();
  saving = task;
  await task;
  if (saving === task) saving = null;
}
async function boot() {
  try {
    const saved = await loadSave();
    worker.postMessage({ type: "init", world: saved });
    if (saved) toast("Monde restauré en pause. Appuyez sur ▶ pour reprendre.");
  } catch {
    toast("Stockage local inaccessible. Utilisez l’export de fichier.");
    worker.postMessage({ type: "init" });
  }
}
worker.onmessage = (event) => {
  const m = event.data;
  if (m.type === "state") {
    world = m.world;
    speed = m.speed;
    ready = true;
    if (view) document.querySelector("#loading")?.remove();
    if (viewSeed !== null && viewSeed !== world!.seed) {
      view?.dispose();
      $("#world").replaceChildren();
      try {
        view = new WorldView($("#world"), (id) => selectPerson(id));
      } catch {
        view = null;
        toast("Le rendu 3D n’a pas pu être recréé.");
      }
    }
    viewSeed = world!.seed;
    view?.setSpeed(speed);
    view?.update(world!);
    render();
  } else if (m.type === "snapshot") {
    snapshotRequests.get(m.request)?.(m.world);
    snapshotRequests.delete(m.request);
  } else if (m.type === "loaded") {
    toast("Sauvegarde validée et chargée en pause.");
    selected = null;
    $("#person-panel").hidden = true;
    modal = null;
    renderModal();
    void (async () => {
      if (saving) await saving;
      await save(true);
    })();
  } else if (m.type === "error") {
    toast(`Action refusée : ${m.message}`);
    if (!ready) {
      $("#loading").innerHTML =
        '<h2>La sauvegarde ne peut pas être chargée.</h2><p>Elle a été conservée. Importez une autre sauvegarde ou créez un nouveau monde.</p><button class="button" data-action="files">Gérer les sauvegardes</button>';
    }
  }
};
worker.onerror = () =>
  toast(
    "Le moteur a rencontré une erreur. Exportez la dernière sauvegarde disponible.",
  );
function render() {
  if (!world) return;
  const w = world;
  const alive = w.people.filter((p) => p.alive).length,
    dead = 100 - alive;
  $("#day").textContent = `Jour ${Math.floor(w.time / w.dayLength) + 1}`;
  $(".seed").textContent = `GRAINE ${w.seed}`;
  $("#clan-cards").innerHTML = CLANS.map((c, i) => {
    const t = totals(w, i).total,
      pop = w.people.filter((p) => p.clan === i && p.alive).length;
    return `<button class="clan-card ${i === clan ? "selected" : ""}" data-clan="${i}" style="--clan:${c.color}"><div class="clan-top"><span class="clan-sigil">${icon(i === 0 ? "spark" : i === 1 ? "leaf" : i === 2 ? "mountain" : "sun")}</span><div><h3>${c.name}</h3><span>${c.leader}</span></div>${icon("chevron")}</div><div class="clan-stats"><span>${icon("people")} ${pop}<small>membres</small></span><span>${icon("home")} ${w.clans[i].built}<small>abris</small></span><b>ÂGE I</b></div><div class="clan-resource"><span>${icon("leaf")} ${fmt(t.food)} nourriture</span><span class="clan-state ${t.food < 35 ? "warning" : ""}">${t.food < 35 ? "Réserves faibles" : "Survie primitive"}</span></div></button>`;
  }).join("");
  $("#metrics").innerHTML =
    `<div>${icon("people")}<span><strong>${alive}</strong> habitants</span></div><i></i><div>${icon("flag")}<span><strong>4</strong> civilisations</span></div><i></i><div>${icon("home")}<span><strong>${w.buildings.filter((b) => b.complete).length}</strong> abris</span></div>${dead ? `<i></i><div><span>${dead} décès</span></div>` : ""}`;
  $("#leader-name").textContent = CLANS[clan].leader;
  $("#leader-goal").textContent = w.clans[clan].goal;
  $("#region-name").textContent = `Terres des ${CLANS[clan].name}`;
  $("#world-hour").textContent =
    `${String(Math.floor(w.hour)).padStart(2, "0")}:${String(Math.floor((w.hour % 1) * 60)).padStart(2, "0")}`;
  $("#weather-label").textContent = weatherNames[w.weather];
  $("#weather-icon").innerHTML = icon(
    w.weather === "clear" || w.weather === "heat" ? "sun" : "rain",
  );
  $(".play-toggle").innerHTML = icon(speed === 0 ? "play" : "pause");
  $(".play-toggle").setAttribute(
    "aria-label",
    speed === 0 ? "Reprendre la simulation" : "Mettre en pause",
  );
  document
    .querySelectorAll<HTMLButtonElement>("[data-speed]")
    .forEach((b) =>
      b.classList.toggle("active", Number(b.dataset.speed) === speed),
    );
  $(".live-dot").classList.toggle("paused", speed === 0);
  if (w.sequence !== lastSequence) {
    lastSequence = w.sequence;
    $("#chronicle").innerHTML = w.events
      .slice(-5)
      .reverse()
      .map(
        (e) =>
          `<article class="chronicle-event"><span class="event-symbol" style="color:${e.clan !== null ? CLANS[e.clan].color : "#d9c99b"}">${icon(e.kind === "building" ? "home" : e.kind === "founding" ? "flag" : e.kind === "divine" ? "spark" : e.kind === "death" ? "heart" : "compass")}</span><div><small>JOUR ${Math.floor(e.time / w.dayLength) + 1} · ${e.clan !== null ? CLANS[e.clan].name.toUpperCase() : "LE MONDE"}</small><p>${escape(e.text)}</p></div></article>`,
      )
      .join("");
  }
  if (selected) renderPerson();
  if (modal === "inventory") renderInventoryBody();
}
function selectClan(c: number) {
  clan = c;
  view?.goClan(c);
  $("#sidebar").classList.remove("mobile-open");
  render();
  if (god) renderGod();
}
function selectPerson(id: string) {
  selected = id;
  const p = world?.people.find((p) => p.id === id);
  if (!p) return;
  clan = p.clan;
  view?.selectPerson(p);
  renderPerson();
}
function meter(label: string, value: number, color = "#9bbb88") {
  return `<div class="stat-meter"><span>${label}<b>${Math.round(value)} / 100</b></span><div><i style="width:${value}%;background:${color}"></i></div></div>`;
}
function renderPerson() {
  if (!world || !selected) return;
  const p = world.people.find((p) => p.id === selected);
  if (!p) return;
  const bag = inventory(world, p.id);
  $("#person-panel").hidden = false;
  $("#person-panel").innerHTML =
    `<div class="profile-top"><span class="eyebrow">${CLANS[p.clan].name.toUpperCase()} · ${p.leader ? "CHEF" : "CITOYEN"}</span><button class="icon-button" data-action="close-person" title="Fermer">${icon("close")}</button></div><div class="person-name"><span class="avatar" style="--clan:${CLANS[p.clan].color}">${p.name[0]}</span><div><h2>${p.name}</h2><p>${p.alive ? roleNames[p.role] : "Décédé"} · ${p.personality}</p></div></div><p class="person-activity">${icon("compass")} ${p.alive ? phaseNames[p.phase] : "Identité conservée dans l’histoire"}</p>${meter("Santé", p.health)}${meter("Faim · 0 = rassasié", p.hunger, "#dfb577")}${meter("Soif · 0 = hydraté", p.thirst, "#8bbcc6")}${meter("Énergie", p.energy)}<div class="skill-grid"><span>Construction <b>${Math.round(p.building)}</b></span><span>Récolte <b>${Math.round(p.harvesting)}</b></span><span>Force <b>${Math.round(p.strength)}</b></span><span>Combat¹ <b>${Math.round(p.combat)}</b></span><span>Intelligence <b>${Math.round(p.intelligence)}</b></span><span>Loyauté¹ <b>${Math.round(p.loyalty)}</b></span><span>Vitesse <b>${p.speed.toFixed(1)}</b></span><span>Expérience <b>${fmt(p.experience)}</b></span></div><h4>Inventaire transporté</h4><div class="bag-items">${
      RESOURCES.filter((r) => bag.stock[r])
        .map((r) => `<span>${RESOURCE_LABELS[r]} <b>${bag.stock[r]}</b></span>`)
        .join("") || "<small>Aucun objet transporté actuellement.</small>"
    }</div><p class="emotion">${p.emotion}</p><small class="muted">${p.history.map(escape).join(" · ")}<br>¹ Données préparées ; combat, relations et personnalité décisionnelle non implémentés. Force et intelligence : données individuelles préparées.</small><button class="button full follow-button" data-action="follow">${icon("eye")} Suivre ${p.name}</button>${god ? '<button class="button full" data-action="heal">Soigner ce personnage</button>' : ""}`;
}
function openModal(name: string) {
  modal = name;
  if (name === "inventory") {
    tab = "overview";
    filter = "";
  }
  renderModal();
}
function closeModal() {
  modal = null;
  $("#modal-root").innerHTML = "";
}
function shell(title: string, kicker: string, body: string, wide = false) {
  return `<div class="modal-backdrop"><section class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true" aria-label="${title}"><header><div><span class="eyebrow">${kicker}</span><h2>${title}</h2></div><button class="icon-button" data-action="close-modal" aria-label="Fermer">${icon("close")}</button></header>${body}</section></div>`;
}
function renderModal() {
  if (!modal) {
    $("#modal-root").innerHTML = "";
    return;
  }
  if (modal === "inventory") {
    $("#modal-root").innerHTML = shell(
      "Les ressources du monde",
      "OBSERVATOIRE ÉCONOMIQUE",
      `<div class="inventory-toolbar"><div class="tabs">${[
        ["overview", "Stocks du clan"],
        ["locations", "Emplacements"],
        ["flows", "Production & consommation"],
        ["compare", "Comparer"],
        ["people", "Personnages"],
      ]
        .map(
          ([id, label]) =>
            `<button data-tab="${id}" class="${tab === id ? "active" : ""}">${label}</button>`,
        )
        .join(
          "",
        )}</div><div class="inventory-filters"><select id="inventory-clan" aria-label="Civilisation">${CLANS.map((c, i) => `<option value="${i}" ${i === clan ? "selected" : ""}>${c.name}</option>`).join("")}</select><label class="search">${icon("search")}<input id="resource-search" placeholder="Rechercher une ressource…" value="${escape(filter)}"></label></div></div><div id="inventory-body"></div>`,
      true,
    );
    renderInventoryBody();
  } else if (modal === "files") {
    $("#modal-root").innerHTML = shell(
      "Votre monde, conservé.",
      "SAUVEGARDE & REPRISE",
      `<div class="modal-content"><p>Le monde est <strong>en pause en votre absence</strong>. Il n’est pas simulé sur un serveur. Une sauvegarde automatique est tentée toutes les 30 secondes et au passage en arrière-plan.</p><div class="storage-status">${icon("save")}<span>${lastSaved}<small>IndexedDB · cet appareil uniquement</small></span></div><div class="file-actions"><button class="button" data-action="save">${icon("save")} Sauvegarder maintenant</button><button class="button" data-action="export">${icon("download")} Exporter un fichier JSON</button><button class="button" data-action="import">${icon("upload")} Charger un fichier</button><button class="button" data-action="previous">${icon("clock")} Restaurer la sauvegarde locale précédente</button></div><p class="muted">La version précédente de la sauvegarde locale est conservée. Le navigateur peut supprimer son stockage : exportez vos parties importantes. Un fichier importé est validé puis ouvert en pause.</p><button class="button danger" data-action="new">Créer un nouveau monde…</button><p class="muted">Android et Windows ne sont pas encore générés. Aucun faux téléchargement n’est proposé.</p></div>`,
    );
  } else if (modal === "help") {
    $("#modal-root").innerHTML = shell(
      "Observer le commencement",
      "GUIDE & ÉTAT DE LA VERSION",
      `<div class="modal-content"><h3>Se déplacer</h3><p><strong>Souris :</strong> glisser pour orbiter, clic droit pour déplacer, molette pour zoomer. Cliquez sur une civilisation pour y aller, sur un habitant pour sa fiche.</p><p><strong>Tactile :</strong> un doigt pour tourner, deux doigts pour zoomer et déplacer. Le bouton drapeau ouvre les civilisations sur téléphone.</p><p>La caméra est sans collision et peut passer sous le terrain. La coupe souterraine, les cavernes et les tunnels ne sont pas encore implémentés.</p><h3>Fonctionnel dans cette version</h3><p>100 identités, déplacements directs, besoins, récolte, transport, réservations, construction de cinq abris maximum par clan, stocks physiques, consommation, mortalité, sauvegarde locale et premiers pouvoirs divins.</p><h3>Non encore implémenté</h3><p>Modèles ouverts connectés, navigation avec obstacles, société et dialogues, agriculture, faune, diplomatie, combat, terrain creusable, météo avancée et applications natives. Les modèles de personnages sont procéduraux et provisoires.</p><div class="notice">Les quatre chefs utilisent actuellement un <strong>secours à règles locales</strong>. Aucun fournisseur ni modèle externe n’est présenté comme connecté.</div><p>La pluie recharge les sources ; la neige ralentit les déplacements ; la canicule augmente la soif ; la tempête interrompt le travail pour un retour au village. Les dégâts climatiques ne sont pas encore simulés.</p><p class="muted">La première tranche valide le fonctionnement du noyau ; elle ne représente pas le jeu final.</p></div>`,
    );
  }
}
function sparkline(values: number[]) {
  if (values.length < 2)
    return '<p class="muted">La courbe apparaîtra après 20 secondes simulées.</p>';
  const max = Math.max(1, ...values),
    min = Math.min(...values),
    range = Math.max(10, max - min);
  return `<svg class="sparkline" viewBox="0 0 600 70" preserveAspectRatio="none" aria-label="Évolution réelle du stock"><path d="${values.map((v, i) => `${i ? "L" : "M"}${(i / (values.length - 1)) * 600},${65 - ((v - min) / range) * 57}`).join(" ")}" fill="none" stroke="#94b88b" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`;
}
function renderInventoryBody() {
  if (!world || !$("#inventory-body")) return;
  const w = world,
    t = totals(w, clan);
  const resources = RESOURCES.filter((r) =>
    RESOURCE_LABELS[r]
      .toLocaleLowerCase("fr")
      .includes(filter.toLocaleLowerCase("fr")),
  );
  let body = "";
  if (tab === "overview") {
    const alerts = [
      t.total.food < 35 ? "Réserve de nourriture faible" : null,
      t.total.water < 35 ? "Réserve d’eau faible" : null,
    ].filter(Boolean);
    body = `<div class="inventory-summary"><div><span>RESSOURCES PHYSIQUES</span><strong>${fmt(Object.values(t.total).reduce((a, b) => a + b, 0))}</strong><small>unités possédées, tous emplacements</small></div><div><span>EN TRANSPORT</span><strong>${fmt(Object.values(t.carried).reduce((a, b) => a + b, 0))}</strong><small>déjà incluses dans le total</small></div><div><span>RÉSERVÉES</span><strong>${fmt(Object.values(t.reserved).reduce((a, b) => a + b, 0))}</strong><small>sous-ensemble, non disponible</small></div></div>${alerts.length ? `<div class="notice warning">${alerts.join(" · ")}</div>` : ""}<div class="table-wrap"><table><thead><tr><th>Ressource</th><th>Total</th><th>Disponible¹</th><th>Réservé</th><th>Transporté</th><th>Stocké²</th></tr></thead><tbody>${resources.map((r) => `<tr><td>${RESOURCE_LABELS[r]}</td><td><strong>${fmt(t.total[r])}</strong></td><td>${fmt(t.available[r])}</td><td>${fmt(t.reserved[r])}</td><td>${fmt(t.carried[r])}</td><td>${fmt(t.stored[r])}</td></tr>`).join("")}</tbody></table></div><p class="muted">¹ Non réservé, y compris les sacs et dépôts ; pas nécessairement accessible instantanément. ² Hors sacs, y compris les chantiers et dépôts au sol. Les ressources à zéro ne sont pas encore exploitées dans cette tranche.</p><h4>Évolution du bois · ${CLANS[clan].name}</h4>${sparkline(w.samples.map((s) => s.clans[clan].wood))}<p class="muted">Échantillon toutes les 20 secondes simulées · ${w.samples.length} points conservés (180 maximum).</p>`;
  } else if (tab === "locations") {
    body = `<p class="muted">Emplacements non vides du clan. Les matériaux au chantier restent physiques jusqu’à leur incorporation au bâtiment.</p><div class="table-wrap"><table><thead><tr><th>Emplacement</th><th>Ressource</th><th>Quantité</th><th>Réservée</th></tr></thead><tbody>${
      w.inventories
        .filter((i) => i.clan === clan)
        .flatMap((i) =>
          resources
            .filter((r) => i.stock[r] > 0)
            .map(
              (r) =>
                `<tr><td>${escape(i.label)}<small class="table-id">${i.id}</small></td><td>${RESOURCE_LABELS[r]}</td><td>${i.stock[r]}</td><td>${i.reserved[r]}</td></tr>`,
            ),
        )
        .join("") || '<tr><td colspan="4">Aucun stock correspondant.</td></tr>'
    }</tbody></table></div>`;
  } else if (tab === "flows") {
    const f = w.clans[clan].flows;
    body = `<p class="muted">Flux cumulés depuis la fondation. Un transfert n’est ni une récolte ni une production. Les réserves initiales ne sont pas comptées comme production.</p><div class="table-wrap"><table><thead><tr><th>Ressource</th><th>Récoltée</th><th>Produite</th><th>Consommée</th><th>Perdue</th><th>Don divin</th></tr></thead><tbody>${resources.map((r) => `<tr><td>${RESOURCE_LABELS[r]}</td><td>${f.harvested[r]}</td><td>${f.produced[r]}</td><td>${f.consumed[r]}</td><td>${f.lost[r]}</td><td>${f.divine[r]}</td></tr>`).join("")}</tbody></table></div><p class="muted">L’artisanat et la perte par destruction ne sont pas encore implémentés ; leurs flux restent donc nuls.</p>`;
  } else if (tab === "compare") {
    body = `<div class="table-wrap"><table><thead><tr><th>Ressource</th>${CLANS.map((c) => `<th style="color:${c.color}">${c.name}</th>`).join("")}</tr></thead><tbody>${resources.map((r) => `<tr><td>${RESOURCE_LABELS[r]}</td>${CLANS.map((_, i) => `<td>${fmt(totals(w, i).total[r])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  } else if (tab === "people") {
    body = `<div class="people-grid">${w.people
      .filter((p) => p.clan === clan)
      .map(
        (p) =>
          `<button class="person-row" data-person="${p.id}"><span class="tiny-avatar" style="background:${CLANS[clan].color}">${p.name[0]}</span><div><strong>${p.name}</strong><small>${p.alive ? roleNames[p.role] : "Décédé"} · ${p.leader ? "Chef de clan" : p.emotion}</small></div>${icon("chevron")}</button>`,
      )
      .join("")}</div>`;
  }
  $("#inventory-body").innerHTML = body;
}
function renderGod() {
  $("#god-panel").hidden = !god;
  $(".god-button").classList.toggle("active", god);
  if (!god) {
    if (selected) renderPerson();
    return;
  }
  $("#god-panel").innerHTML =
    `<div class="panel-heading"><div><span class="eyebrow">INTERVENTIONS DIVINES</span><h2>Façonner le monde</h2></div><button class="icon-button" data-action="god" aria-label="Fermer le mode Dieu">${icon("close")}</button></div><div class="god-content"><p class="muted">Chaque intervention est appliquée au noyau et inscrite dans la chronique.</p><h3>${icon("rain")} Climat</h3><div class="weather-options">${Object.entries(
      weatherNames,
    )
      .map(
        ([id, name]) =>
          `<button class="button" data-weather="${id}">${name}</button>`,
      )
      .join(
        "",
      )}</div><h3>${icon("clock")} Heure solaire</h3><form id="time-form"><input name="hour" type="number" min="0" max="23.99" step="0.25" value="12" aria-label="Heure solaire"><button class="button" type="submit">Appliquer</button></form><p class="muted">Change l’éclairage, sans vieillir les habitants.</p><h3>${icon("box")} Donner des ressources</h3><form id="resource-form"><select name="clan" aria-label="Clan destinataire">${CLANS.map((c, i) => `<option value="${i}" ${i === clan ? "selected" : ""}>${c.name}</option>`).join("")}</select><select name="resource" aria-label="Ressource">${RESOURCES.map((r) => `<option value="${r}">${RESOURCE_LABELS[r]}</option>`).join("")}</select><input name="quantity" type="number" min="1" max="1000000" value="50" required aria-label="Quantité"><button class="button primary" type="submit">${icon("spark")} Déposer dans la réserve</button></form><h3>${icon("heart")} Un habitant à protéger</h3><p class="muted">Sélectionnez un personnage dans le monde ou dans l’inventaire pour le suivre ou le soigner.</p><button class="button full" data-action="people">${icon("people")} Choisir un personnage</button><div class="notice">Terrain, animaux, résurrection et catastrophes : lots ultérieurs, pas de commandes factices.</div></div>`;
  if (selected) renderPerson();
}
app.addEventListener("click", async (event) => {
  try {
    const el = (event.target as Element).closest<HTMLElement>(
      "button,[data-clan],[data-person],.brand",
    );
    if (!el) return;
    if (el.classList.contains("brand")) {
      event.preventDefault();
      view?.goOverview();
      return;
    }
    if (el.dataset.clan !== undefined) {
      selectClan(Number(el.dataset.clan));
      return;
    }
    if (el.dataset.speed) {
      worker.postMessage({ type: "speed", speed: Number(el.dataset.speed) });
      return;
    }
    if (el.dataset.tab) {
      tab = el.dataset.tab;
      renderModal();
      return;
    }
    if (el.dataset.person) {
      closeModal();
      selectPerson(el.dataset.person);
      const p = world?.people.find((p) => p.id === el.dataset.person);
      if (p) view?.followPerson(p);
      return;
    }
    if (el.dataset.weather) {
      send({
        type: "weather",
        weather: el.dataset.weather as World["weather"],
      });
      return;
    }
    switch (el.dataset.action) {
      case "save":
        await save();
        break;
      case "pause":
        worker.postMessage({ type: "speed", speed: speed === 0 ? 1 : 0 });
        break;
      case "overview":
        view?.goOverview();
        break;
      case "focus":
        view?.goClan(clan);
        break;
      case "clans":
        $("#sidebar").classList.toggle("mobile-open");
        break;
      case "inventory":
        openModal("inventory");
        break;
      case "people":
        openModal("inventory");
        tab = "people";
        renderModal();
        break;
      case "help":
        openModal("help");
        break;
      case "files":
        openModal("files");
        break;
      case "close-modal":
        closeModal();
        break;
      case "god":
        god = !god;
        renderGod();
        break;
      case "close-person":
        selected = null;
        $("#person-panel").hidden = true;
        break;
      case "follow": {
        const p = world?.people.find((p) => p.id === selected);
        if (p) view?.followPerson(p);
        break;
      }
      case "heal":
        if (selected && god) send({ type: "heal", person: selected });
        break;
      case "export": {
        if (!ready) {
          toast("Chargez ou créez un monde avant de l’exporter.");
          break;
        }
        const w = await snapshot(),
          blob = new Blob([JSON.stringify(w)], { type: "application/json" }),
          url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = url;
        a.download = `genesis-jour-${Math.floor(w.time / w.dayLength) + 1}-${Date.now()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        toast("Export du monde généré.");
        break;
      }
      case "import":
        $("#import-file").click();
        break;
      case "previous":
        try {
          const previous = await loadSave("previous");
          if (previous) worker.postMessage({ type: "load", world: previous });
          else toast("Aucune sauvegarde précédente sur cet appareil.");
        } catch {
          toast("Impossible de lire la sauvegarde précédente.");
        }
        break;
      case "new":
        if (
          confirm(
            "Créer un nouveau monde ? Exportez d’abord celui-ci si vous voulez le conserver.",
          )
        ) {
          worker.postMessage({
            type: "new",
            seed: Math.floor(Math.random() * 999_999_999),
          });
          closeModal();
          selected = null;
          $("#person-panel").hidden = true;
          toast("Nouveau monde créé. Les identités initiales sont restaurées.");
        }
        break;
    }
  } catch {
    toast("Action impossible : le moteur ou le stockage ne répond pas.");
  }
});
app.addEventListener("submit", (event) => {
  const form = event.target as HTMLFormElement;
  event.preventDefault();
  if (!god) return;
  const data = new FormData(form);
  if (form.id === "time-form")
    send({ type: "hour", hour: Number(data.get("hour")) });
  if (form.id === "resource-form")
    send({
      type: "resource",
      clan: Number(data.get("clan")),
      resource: data.get("resource") as Resource,
      quantity: Number(data.get("quantity")),
    });
});
app.addEventListener("input", (event) => {
  const el = event.target as HTMLInputElement;
  if (el.id === "resource-search") {
    filter = el.value;
    renderInventoryBody();
  }
});
app.addEventListener("change", async (event) => {
  const el = event.target as HTMLInputElement;
  if (el.id === "inventory-clan") {
    clan = Number(el.value);
    renderInventoryBody();
  }
  if (el.id === "import-file") {
    const file = el.files?.[0];
    if (!file) return;
    if (file.size > 12_000_000) {
      toast("Fichier trop volumineux (12 Mo maximum).");
      el.value = "";
      return;
    }
    try {
      const data = JSON.parse(await file.text());
      worker.postMessage({ type: "load", world: data });
    } catch {
      toast("Le fichier ne contient pas un document JSON valide.");
    }
    el.value = "";
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeModal();
    if (god) {
      god = false;
      renderGod();
    }
    selected = null;
    $("#person-panel").hidden = true;
  }
  if (
    event.code === "Space" &&
    !(event.target instanceof HTMLInputElement) &&
    !(event.target instanceof HTMLSelectElement) &&
    !(event.target instanceof HTMLButtonElement)
  ) {
    event.preventDefault();
    worker.postMessage({ type: "speed", speed: speed === 0 ? 1 : 0 });
  }
});
let hiddenSpeed = 1;
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenSpeed = speed;
    worker.postMessage({ type: "speed", speed: 0 });
    void save(true);
  } else {
    toast("De retour dans votre monde. La simulation était en pause.");
    if (hiddenSpeed > 0)
      worker.postMessage({ type: "speed", speed: hiddenSpeed });
  }
});
setInterval(() => void save(true), 30_000);
void boot();
