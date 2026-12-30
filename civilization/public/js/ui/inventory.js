// ============================================================
//  InventoryPanel — inventaire global et gestion des stocks.
//  Toutes les quantités sont réelles : elles reflètent la
//  simulation (inventaires des personnages, entrepôts,
//  production et consommation).
// ============================================================
import { CLANS, CLAN_BY_ID } from '../clans/clans.js';
import { RES_LABEL } from './ui.js';

const RESOURCE_ORDER = ['wood', 'stone', 'coal', 'iron', 'gold', 'sand', 'food', 'water', 'seeds', 'planks', 'glass', 'tools', 'weapons', 'earth'];

export class InventoryPanel {
  constructor(sim) {
    this.sim = sim;
    this.open = false;
    this.tab = 'general';
    this.clanSel = CLANS[0].id;
    this._build();
  }

  toggle() {
    this.open = !this.open;
    document.getElementById('inventory-panel').classList.toggle('show', this.open);
    if (this.open) this._render();
  }

  _build() {
    const root = document.getElementById('inventory-panel');
    root.innerHTML = `
      <div class="god-head">
        <b>📦 INVENTAIRE GLOBAL</b>
        <button id="inv-close">✕</button>
      </div>
      <div class="god-tabs">
        <button class="god-tab" data-tab="general">Général</button>
        <button class="god-tab" data-tab="clan">Par clan</button>
        <button class="god-tab" data-tab="character">Par personnage</button>
        <button class="god-tab" data-tab="eco">Production</button>
        <button class="god-tab" data-tab="compare">Comparaison</button>
        <button class="god-tab" data-tab="alerts">Alertes</button>
      </div>
      <div class="god-body"></div>
    `;
    document.getElementById('inv-close').onclick = () => this.toggle();
    for (const tab of root.querySelectorAll('.god-tab')) {
      tab.onclick = () => {
        this.tab = tab.dataset.tab;
        this._render();
      };
    }
    this.elBody = root.querySelector('.god-body');
  }

  _render() {
    const sim = this.sim;
    const st = sim.globalState();
    switch (this.tab) {
      case 'general': {
        // totaux sur les 4 clans
        const totals = {};
        for (const c of st.clans) {
          for (const [res, qty] of Object.entries(c.storage)) totals[res] = (totals[res] ?? 0) + qty;
        }
        const carried = {};
        for (const p of sim.people) {
          if (!p.alive) continue;
          for (const [res, qty] of Object.entries(p.inventory)) carried[res] = (carried[res] ?? 0) + qty;
        }
        const rows = RESOURCE_ORDER.filter((r) => (totals[r] ?? 0) > 0 || (carried[r] ?? 0) > 0)
          .map(
            (r) => `<tr><td>${RES_LABEL[r] ?? r}</td><td>${totals[r] ?? 0}</td><td>${carried[r] ?? 0}</td><td>${(totals[r] ?? 0) + (carried[r] ?? 0)}</td></tr>`
          )
          .join('');
        this.elBody.innerHTML = `
          <table class="inv-table">
            <thead><tr><th>Ressource</th><th>Stocké</th><th>Transporté</th><th>Total</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="4" class="muted">aucune ressource</td></tr>'}</tbody>
          </table>`;
        break;
      }
      case 'clan': {
        const rows = RESOURCE_ORDER.map((r) => {
          const vals = st.clans.map((c) => (c.storage[r] ?? 0) + this._carried(c.id, r));
          return `<tr><td>${RES_LABEL[r] ?? r}</td>${vals.map((v) => `<td>${v}</td>`).join('')}</tr>`;
        }).join('');
        this.elBody.innerHTML = `
          <table class="inv-table">
            <thead><tr><th>Ressource</th>${st.clans.map((c) => `<th style="color:${CLAN_BY_ID[c.id].colors[0]}">${c.name}</th>`).join('')}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <h4>Stocks détaillés — ${CLAN_BY_ID[this.clanSel].name}</h4>
          <select id="inv-clan-sel">${CLANS.map((c) => `<option value="${c.id}" ${c.id === this.clanSel ? 'selected' : ''}>${c.name}</option>`).join('')}</select>
          ${this._clanDetail(this.clanSel)}`;
        document.getElementById('inv-clan-sel').onchange = (e) => {
          this.clanSel = e.target.value;
          this._render();
        };
        break;
      }
      case 'character': {
        const people = sim.people.filter((p) => p.alive);
        const opts = people.map((p) => `<option value="${p.id}">${p.name} (${sim.clanName(p.clanId)})</option>`).join('');
        this.elBody.innerHTML = `
          <select id="inv-char-sel">${opts}</select>
          <div id="inv-char-detail"></div>`;
        const sel = document.getElementById('inv-char-sel');
        if (!sel.value) sel.value = people[0]?.id ?? '';
        const render = () => {
          const p = sim.people.find((m) => m.id === sel.value);
          if (!p) {
            document.getElementById('inv-char-detail').innerHTML = '<div class="muted">Personnage introuvable.</div>';
            return;
          }
          const rows = Object.entries(p.inventory).filter(([, v]) => v > 0)
            .map(([r, v]) => `<tr><td>${RES_LABEL[r] ?? r}</td><td>${v}</td></tr>`).join('');
          document.getElementById('inv-char-detail').innerHTML = `
            <table class="inv-table"><thead><tr><th>Ressource</th><th>Quantité</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="2" class="muted">inventaire vide</td></tr>'}</tbody></table>
            <p class="god-hint">Port maximal implicite : ${12 + Math.round(p.stats.strength * 1.5)} (carried : ${p.carry}).</p>`;
        };
        sel.onchange = render;
        render();
        break;
      }
      case 'eco': {
        const rows = RESOURCE_ORDER.map((r) => {
          const cells = st.clans.map((c) => {
            const state = sim.clanState(c.id);
            const prod = state.produced?.[r] ?? 0;
            const cons = state.consumed?.[r] ?? 0;
            return `<td>${prod} / ${cons}</td>`;
          });
          return `<tr><td>${RES_LABEL[r] ?? r}</td>${cells.join('')}</tr>`;
        }).join('');
        this.elBody.innerHTML = `
          <table class="inv-table">
            <thead><tr><th>Ressource</th>${st.clans.map((c) => `<th>${c.name} prod/cons</th>`).join('')}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
          <p class="god-hint">Produit = récolté/rapporté. Consomé = mangé par les personnages.</p>`;
        break;
      }
      case 'compare': {
        const score = (c) => Object.values(c.storage).reduce((a, b) => a + b, 0);
        const ranked = [...st.clans].sort((a, b) => score(b) - score(a));
        const rows = ranked.map((c, i) => {
          const s = score(c);
          const bar = `<div class="bar"><i style="width:${Math.min(100, s / Math.max(1, score(ranked[0])) * 100)}%"></i></div>`;
          return `<tr><td>${i + 1}. ${c.name}</td><td>${s}</td><td>${bar}</td><td>${c.populationAlive}</td></tr>`;
        }).join('');
        this.elBody.innerHTML = `
          <table class="inv-table">
            <thead><tr><th>Civilisation</th><th>Richesse totale</th><th>Richesse</th><th>Population</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`;
        break;
      }
      case 'alerts': {
        const alerts = [];
        for (const c of st.clans) {
          if ((c.storage.food ?? 0) < c.populationAlive * 3) {
            alerts.push({ clan: c.name, level: 'danger', text: `${c.name} : nourriture critique (${c.storage.food ?? 0} pour ${c.populationAlive} personnes).` });
          }
          if ((c.storage.water ?? 0) < 50) {
            alerts.push({ clan: c.name, level: 'warn', text: `${c.name} : réserves d'eau basses.` });
          }
          if ((c.storage.wood ?? 0) < 40) {
            alerts.push({ clan: c.name, level: 'warn', text: `${c.name} : bois insuffisant pour la construction.` });
          }
          if (c.war) alerts.push({ clan: c.name, level: 'danger', text: `${c.name} est en guerre.` });
          if (c.morale < 35) alerts.push({ clan: c.name, level: 'warn', text: `${c.name} : morale au plus bas.` });
        }
        this.elBody.innerHTML = alerts.length
          ? alerts.map((a) => `<div class="alert ${a.level}">⚠️ ${a.text}</div>`).join('')
          : '<div class="muted">Aucune alerte — les quatre clans sont approvisionnés.</div>';
        break;
      }
    }
  }

  _carried(cid, res) {
    let total = 0;
    for (const p of this.sim.people) {
      if (p.clanId === cid && p.alive) total += (p.inventory[res] ?? 0);
    }
    return total;
  }

  _clanDetail(cid) {
    const sim = this.sim;
    const state = sim.clanState(cid);
    const warehouses = sim.world.buildings.filter((b) => b.clanId === cid && b.type === 'warehouse');
    const carried = {};
    for (const p of sim.people) {
      if (p.clanId === cid && p.alive) {
        for (const [r, v] of Object.entries(p.inventory)) carried[r] = (carried[r] ?? 0) + v;
      }
    }
    const whRows = warehouses.length
      ? warehouses.map((w, i) => {
          const entries = Object.entries(w.storage ?? {}).filter(([, v]) => v > 0).map(([r, v]) => `${RES_LABEL[r] ?? r}: ${v}`).join(', ');
          return `<div class="wh-card"><b>Entrepôt ${i + 1}</b><span>${entries || 'vide'}</span></div>`;
        }).join('')
      : `<div class="muted">Pas encore d'entrepôt.</div>`;
    const carriedRows = Object.entries(carried).filter(([, v]) => v > 0).map(([r, v]) => `${RES_LABEL[r] ?? r}: ${v}`).join(', ');
    return `
      <h4>Entrepôts</h4>${whRows}
      <h4>Transporté par les membres</h4>
      <div class="muted">${carriedRows || 'rien en transport'}</div>
      <h4>Stock total</h4>
      <div class="muted">${Object.entries(state.storage).filter(([, v]) => v > 0).map(([r, v]) => `${RES_LABEL[r] ?? r}: ${v}`).join(', ') || 'vide'}</div>`;
  }
}
