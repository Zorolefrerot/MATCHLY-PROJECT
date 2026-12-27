// ============================================================
//  UI — tableau de bord, fiches clans/personnages, journal,
//  historique du monde. Négocie uniquement des données réelles
//  de la simulation (pas de chiffres décoratifs).
// ============================================================
import { CLANS, CLAN_BY_ID } from '../clans/clans.js';
import { WEATHER_NAMES } from '../sim/sim.js';

export class UI {
  constructor(sim) {
    this.sim = sim;
    this.selectedClan = null;
    this.selectedCharacter = null;
    this._build();
    this.refresh();
  }

  _build() {
    const root = document.getElementById('ui-root');
    root.innerHTML = `
      <div id="topbar">
        <div id="tb-stats" class="tb-stats"></div>
        <div id="tb-controls" class="tb-controls"></div>
      </div>
      <div id="sidebar">
        <div class="sidebar-title">Civilisations</div>
        <div id="clan-list"></div>
        <div class="sidebar-title">Chronologie</div>
        <div id="history-list" class="history-list"></div>
      </div>
      <div id="sheet-panel" class="sheet-panel"></div>
      <div id="log-panel" class="log-panel"></div>
    `;
    this.elStats = document.getElementById('tb-stats');
    this.elControls = document.getElementById('tb-controls');
    this.elClanList = document.getElementById('clan-list');
    this.elHistory = document.getElementById('history-list');
    this.elSheet = document.getElementById('sheet-panel');
    this.elLog = document.getElementById('log-panel');

    // boutons de contrôle
    this.elControls.innerHTML = `
      <button id="btn-god">🌐 Mode Dieu</button>
      <button id="btn-inventory">📦 Inventaire</button>
      <button id="btn-save">💾 Sauvegarder</button>
      <button id="btn-load">📂 Charger</button>
      <button id="btn-new">🌍 Nouveau monde</button>
    `;
    document.getElementById('btn-god').onclick = () => this.sim.godPanel?.toggle();
    document.getElementById('btn-inventory').onclick = () => this.sim.inventoryPanel?.toggle();
    document.getElementById('btn-save').onclick = () => this.sim.doSave();
    document.getElementById('btn-load').onclick = () => this.sim.doLoad();
    document.getElementById('btn-new').onclick = () => this.sim.newWorld();
  }

  // Rafraîchit le tableau de bord et les listes (données réelles).
  refresh() {
    const gs = this.sim.globalState();
    // barre supérieure
    const clansSummary = gs.clans
      .map(
        (c) => `
        <div class="clan-chip ${c.war ? 'war' : ''}" data-clan="${c.id}">
          <span class="dot" style="background:${CLAN_BY_ID[c.id].colors[0]}"></span>
          <b>${c.name}</b>
          <span class="muted">lv${c.level} · ${c.populationAlive} pop</span>
        </div>`
      )
      .join('');
    this.elStats.innerHTML = `
      <div class="stat">👥 ${gs.totals.alive} vivants</div>
      <div class="stat">⚰️ ${gs.totals.dead} morts</div>
      <div class="stat">🌤️ ${WEATHER_NAMES[gs.weather] ?? gs.weather}</div>
      <div class="stat">🕒 ${this._timeLabel(gs.dayTime)}</div>
      <div class="stat">⏩ x${gs.timeScale === 0 ? 'pause' : gs.timeScale}</div>
      <div class="clan-chips">${clansSummary}</div>
    `;
    for (const chip of this.elStats.querySelectorAll('.clan-chip')) {
      chip.onclick = () => this.showClan(chip.dataset.clan);
    }

    // liste des clans dans la barre latérale
    this.elClanList.innerHTML = gs.clans
      .map(
        (c) => `
        <div class="clan-row ${this.selectedClan === c.id ? 'active' : ''}" data-clan="${c.id}">
          <span class="dot" style="background:${CLAN_BY_ID[c.id].colors[0]}"></span>
          <div>
            <b>${c.name}</b>
            <div class="muted">${c.leader} · lv${c.level} · ${c.populationAlive}/${c.populationAlive + c.populationDead}</div>
          </div>
        </div>`
      )
      .join('');
    for (const row of this.elClanList.querySelectorAll('.clan-row')) {
      row.onclick = () => this.showClan(row.dataset.clan);
    }

    // chronologie
    const hist = this.sim.history.list(40);
    this.elHistory.innerHTML = hist
      .map(
        (h) => `<div class="hist-row"><span class="hist-kind">${HIST_LABEL[h.kind] ?? h.kind}</span>${escapeHtml(h.detail ?? h.text ?? '')}</div>`
      )
      .join('');

    // journal des événements
    if (this.elLog) {
      const recent = this.sim.logs.slice(-25).reverse();
      this.elLog.innerHTML = recent
        .map((l) => `<div class="log-row log-${l.kind}">${escapeHtml(l.text)}</div>`)
        .join('');
    }

    if (this.selectedClan) this._renderClanSheet(gs);
    if (this.selectedCharacter) this._renderCharacterSheet();
  }

  _timeLabel(t) {
    const total = Math.round(t * 24 * 60);
    const h = Math.floor(total / 60);
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  showClan(cid) {
    this.selectedClan = cid;
    this.selectedCharacter = null;
    this.refresh();
  }

  showCharacter(id) {
    this.selectedCharacter = id;
    this.selectedClan = null;
    this.refresh();
  }

  _renderClanSheet(gs) {
    const clans = gs.clans ?? [];
    const c = clans.find((x) => x.id === this.selectedClan);
    if (!c) return;
    const clan = CLAN_BY_ID[c.id];
    const storage = Object.entries(c.storage)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `<li><span class="res">${RES_LABEL[k] ?? k}</span><b>${v}</b></li>`)
      .join('');
    const rels = (c.relations || [])
      .map((r) => `<div class="rel-row"><b>${r.with}</b><span class="${'rel-' + r.status}">${REL_LABEL[r.status] ?? r.status}</span><span>${r.score > 0 ? '+' : ''}${r.score}</span></div>`)
      .join('');
    const decisions = (c.recentDecisions || [])
      .map(
        (d) => `<div class="decision">
          <div class="dec-head">${d.at ? '🕒 ' + Math.round(d.at) + 's' : ''} <span class="src ${d.source}">${d.source === 'llm' ? 'IA' : 'local'}</span></div>
          <div><b>Objectifs :</b> ${(d.priorities || []).join(', ') || '—'}</div>
          <div><b>Stratégie :</b> ${escapeHtml(d.development ?? '—')}</div>
          <div><b>Diplomatie :</b> ${REL_LABEL[d.diplomacy] ?? d.diplomacy}</div>
        </div>`
      )
      .join('');
    const members = clan.members
      .filter((m) => m.alive)
      .slice(0, 12)
      .map(
        (m) => `<div class="member-row" data-char="${m.id}">
          <span class="dot sm" style="background:${clan.colors[0]}"></span>${m.name}${m.isChief ? ' ★' : ''}
        </div>`
      )
      .join('');

    this.elSheet.innerHTML = `
      <div class="sheet">
        <div class="sheet-head" style="border-color:${clan.colors[0]}">
          <div class="sheet-ref">${clan.image ? `<img src="${clan.image}" class="clan-ref">` : ''}</div>
          <div>
            <h2>${c.name}</h2>
            <div class="muted">Chef : ${c.leader} · ${clan.philosophy}</div>
          </div>
        </div>
        <div class="sheet-grid">
          <div><b>Niveau</b><span>${c.level} / 5</span></div>
          <div><b>Population</b><span>${c.populationAlive} vivants</span></div>
          <div><b>Morale</b><span>${c.morale}%</span></div>
          <div><b>Bâtiments</b><span>${Object.values(c.buildings).reduce((a, b) => a + b, 0)}</span></div>
          <div><b>Guerre</b><span>${c.war ? '⚔️ contre ' + clans.find((x) => x.id === c.war)?.name : 'none'}</span></div>
        </div>
        <h3>Stocks du clan</h3>
        <ul class="storage-list">${storage || '<li class="muted">rien stocké</li>'}</ul>
        <h3>Relations</h3>
        ${rels || '<div class="muted">aucune rencontre</div>'}
        <h3>Journal des décisions du chef</h3>
        ${decisions || '<div class="muted">pas encore de délibération</div>'}
        <h3>Membres</h3>
        <div class="member-list">${members}</div>
      </div>
    `;
    for (const row of this.elSheet.querySelectorAll('.member-row')) {
      row.onclick = () => this.showCharacter(row.dataset.char);
    }
  }

  _renderCharacterSheet() {
    const cs = this.sim.characterState(this.selectedCharacter);
    if (!cs) {
      this.elSheet.innerHTML = '<div class="sheet muted">Sélectionne un personnage.</div>';
      return;
    }
    const stats = [
      ['Santé', cs.stats.health],
      ['Faim', cs.stats.hunger],
      ['Eau', cs.stats.water],
      ['Énergie', cs.stats.energy],
      ['Force', cs.stats.strength],
      ['Intelligence', cs.stats.intelligence],
      ['Construction', cs.stats.construction],
      ['Récolte', cs.stats.harvest],
      ['Combat', cs.stats.combat],
      ['Vitesse', cs.stats.speed],
      ['Experience', cs.stats.experience],
      ['Loyauté', cs.loyalty],
    ]
      .map(([k, v]) => `<div class="stat-cell"><b>${k}</b><span>${Math.round(v * 10) / 10}</span></div>`)
      .join('');
    const inv = Object.entries(cs.inventory)
      .filter(([, v]) => v > 0)
      .map(([k, v]) => `<li><span class="res">${RES_LABEL[k] ?? k}</span><b>${v}</b></li>`)
      .join('');
    const traits = Object.entries(cs.traits)
      .map(([k, v]) => `<div class="trait"><b>${TRAIT_LABEL[k] ?? k}</b><div class="bar"><i style="width:${Math.round(v * 100)}%"></i></div></div>`)
      .join('');
    const rels = (cs.relations || [])
      .map((r) => `<div class="rel-row"><b>${r.with}</b><span>${r.affinity > 0 ? '+' : ''}${r.affinity}</span></div>`)
      .join('');

    this.elSheet.innerHTML = `
      <div class="sheet">
        <div class="sheet-head">
          <h2>${cs.name} ${cs.isChief ? '★' : ''}</h2>
          <div class="muted">${cs.clan} · rôle : ${cs.role} ${cs.alive ? '' : '· 💀 mort'}</div>
        </div>
        <div class="sheet-grid">${stats}</div>
        <h3>Personnalité</h3>
        ${traits}
        <h3>Tâche actuelle</h3>
        <div class="muted">${cs.task ? TASK_LABEL[cs.task.type] ?? cs.task.type : 'libre'}</div>
        <h3>Inventaire (porté : ${cs.carry})</h3>
        <ul class="storage-list">${inv || '<li class="muted">vide</li>'}</ul>
        <h3>Relations</h3>
        ${rels || '<div class="muted">aucune relation connue</div>'}
      </div>
    `;
  }
}

export const RES_LABEL = {
  wood: 'bois', stone: 'pierre', coal: 'charbon', iron: 'fer', gold: 'or', sand: 'sable',
  earth: 'terre', food: 'nourriture', water: 'eau', seeds: 'graines', planks: 'planches',
  glass: 'verre', tools: 'outils', weapons: 'armes',
};
export const TRAIT_LABEL = {
  courage: 'Courage', prudence: 'Prudence', ambition: 'Ambition', diligence: 'Diligences', sociabilite: 'Sociabilité',
};
export const TASK_LABEL = {
  forage: 'Récolte de nourriture', harvest: 'Récolte de ressources', build: 'Construction',
  farm: 'Agriculture', guard: 'Garde', explore: 'Exploration', rest: 'Repos', eat: 'Repas',
  fight: 'Combat', carry: 'Transport', fetch: "Recherche d'eau",
};
export const REL_LABEL = {
  unknown: 'inconnu', observed: 'observation', peace: 'paix', trade: 'commerce', allied: 'alliance', war: 'guerre',
};
export const HIST_LABEL = {
  founding: '🏁 Fondation', discovery: '🗺️ Découverte', war: '⚔️ Guerre', peace: '🕊️ Paix',
  construction: '🔨 Construction', destruction: '💥 Destruction', mort: '⚰️ Mort',
  advancement: '📈 Progrès', resurrection: '✨ Résurrection',
};

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
