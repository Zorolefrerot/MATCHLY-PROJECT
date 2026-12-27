// ============================================================
//  ChiefAI — intelligence principale d'un clan (hybride).
//  Toutes les DELAI_DELIBÉRATION secondes de simulation :
//  1. construction du contexte (état du clan),
//  2. délibération via l'API (si disponible), sinon heuristiques
//     locales,
//  3. application : affectation des tâches, commandes de
//     construction, diplomatie.
//  Journal des décisions consultable dans l'interface.
// ============================================================
import { llmDecide } from './llm.js';
import { clamp, dist } from '../core/util.js';

const DELAI_DELIBERATION = 30; // secondes de simulation

export class ChiefAI {
  constructor(clan, sim) {
    this.clan = clan;
    this.sim = sim;
    this.nextDeliberation = 0;
    this.journal = []; // décisions du chef
    this.strategy = { development: 'assurer les besoins de base', diplomacy: 'cautious' };
    this.currentPlan = null;
  }

  clanState() {
    return this.sim.clanState(this.clan.id);
  }

  // Construit le contexte de délibération.
  buildContext() {
    const st = this.clanState();
    const food = st.storage.food ?? 0;
    const water = st.storage.water ?? 0;
    const wood = st.storage.wood ?? 0;
    const stone = st.storage.stone ?? 0;
    const iron = st.storage.iron ?? 0;
    const alive = st.populationAlive;
    const threatened = st.threatened;
    const contacts = Object.keys(st.relations ?? {}).length;
    return {
      clan: this.clan.name,
      chef: this.clan.leaderName,
      population: alive,
      dead: st.populationDead,
      food,
      water,
      wood,
      stone,
      iron,
      gold: st.storage.gold ?? 0,
      level: st.level,
      morale: Math.round(st.morale),
      threatened,
      contacts,
      villages: st.buildings.length,
      recentEvents: st.recentEvents.slice(-5),
    };
  }

  async deliberationTick(simTime) {
    if (simTime < this.nextDeliberation) return;
    this.nextDeliberation = simTime + DELAI_DELIBERATION + Math.random() * 10;

    const context = this.buildContext();
    let decision = null;
    let source = 'local';
    try {
      decision = await llmDecide(context, 12000);
      if (decision) source = decision.source === 'llm' ? 'llm' : 'local';
    } catch {
      decision = null;
    }
    if (!decision) {
      decision = localDeliberation(context, this.clan);
      source = 'local';
    }
    this.applyDecision(decision, source, context);
  }

  // Applique la décision : affectation des tâches réelles dans le monde.
  applyDecision(decision, source, context) {
    const sim = this.sim;
    const clan = this.clan;
    const alive = clan.members.filter((m) => m.alive);

    this.strategy = {
      development: decision.development || 'assurer les besoins de base',
      diplomacy: decision.diplomacy || 'cautious',
    };
    this.currentPlan = decision;

    // Journal de décision (décisions, objectifs, résumés — pas de « pensées privées »)
    this.journal.unshift({
      at: sim.time,
      clan: clan.name,
      source,
      priorities: decision.priorities || [],
      assignments: decision.assignments || [],
      development: this.strategy.development,
      diplomacy: this.strategy.diplomacy,
    });
    if (this.journal.length > 60) this.journal.pop();
    sim.clanState(clan.id).recentDecisions = this.journal.slice(0, 5);

    // 1. Ordres de construction si besoin
    this._ensureConstructions(context);

    // 2. Affectation des tâches
    const roleTask = {
      forager: () => ({ type: 'forage' }),
      logger: () => ({ type: 'harvest', kind: 'tree' }),
      quarry: () => ({ type: 'harvest', kind: 'rock' }),
      farmer: () => ({ type: 'farm' }),
      builder: () => ({ type: 'build' }),
      guard: () => ({ type: 'guard' }),
      explorer: () => ({ type: 'explore' }),
      worker: () => ({ type: 'build' }),
    };

    const assignments = decision.assignments || [];
    let cursor = 0;
    for (const a of assignments) {
      const make = roleTask[a.role] || roleTask.worker;
      for (let i = 0; i < (a.count ?? 0) && cursor < alive.length; i++, cursor++) {
        const member = alive[cursor];
        sim.brains.get(member.id)?.assignTask(make());
      }
    }
    // le reste : tâche de remplissage selon les besoins
    for (; cursor < alive.length; cursor++) {
      sim.brains.get(alive[cursor].id)?.assignTask(this.giveIdleTask(alive[cursor]));
    }

    // 3. Diplomatie : l'approche influence les relations découvertes
    sim.applyDiplomacyStance(clan.id, this.strategy.diplomacy);

    sim.log(
      `[${clan.leaderName}] ${this.strategy.development} (${source === 'llm' ? 'IA' : 'délibération locale'})`,
      'chief'
    );
  }

  // Lance des chantiers selon le niveau et les besoins.
  _ensureConstructions(context) {
    const sim = this.sim;
    const clan = this.clan;
    const st = this.clanState();
    const village = sim.villageAnchor(clan.id);
    if (!village) return;

    const counts = sim.countBuildings(clan.id);
    const want = [];
    if (counts.shelter === 0) want.push('shelter');
    if (counts.house < Math.max(3, Math.floor(st.populationAlive / 6))) want.push('house');
    if (!counts.warehouse) want.push('warehouse');
    if (counts.farm === 0 && st.level >= 2) want.push('farm');
    if (st.level >= 2 && counts.watchtower < 1) want.push('watchtower');
    if (st.level >= 3 && counts.wall === 0) want.push('wall');
    if (st.level >= 4 && counts.fort === 0) want.push('fort');
    if (st.level >= 5 && !counts.hall) want.push('hall');

    for (const type of want.slice(0, 2)) {
      if (sim.hasOpenSite(clan.id)) break;
      const site = sim.createBuildSite(clan.id, type, village);
      if (site) sim.log(`[${clan.leaderName}] lance la construction d'un ${site.typeLabel}.`, 'chief');
    }
  }

  // Tâche par défaut pour un membre sans affectation (besoins d'abord).
  giveIdleTask(p) {
    const st = this.clanState();
    if (st.storage.food ?? 0 < st.populationAlive * 3) return { type: 'forage' };
    if ((st.storage.wood ?? 0) < 80) return { type: 'harvest', kind: 'tree' };
    if ((st.storage.stone ?? 0) < 60) return { type: 'harvest', kind: 'rock' };
    if (sim_hasOpenSite(this.sim, this.clan.id)) return { type: 'build' };
    if (this.sim.isNight && p.stats.energy < 30) return { type: 'rest' };
    return { type: 'explore' };
  }
}

function sim_hasOpenSite(sim, clanId) {
  return sim.buildSystem.hasOpenSite(clanId);
}

// Délibération locale heuristique (fallback hors-API).
function localDeliberation(context, clan) {
  const c = context;
  const pop = Math.max(1, c.population);
  const assignments = [];
  if (c.food < pop * 4) assignments.push({ role: 'forager', count: Math.min(5, pop), task: 'récolter de la nourriture' });
  if ((c.wood ?? 0) < 120) assignments.push({ role: 'logger', count: Math.min(4, pop), task: 'couper du bois' });
  if ((c.stone ?? 0) < 80) assignments.push({ role: 'quarier', count: Math.min(3, pop), task: 'extraire de la pierre' });
  if (c.threatened) assignments.push({ role: 'guard', count: Math.max(3, Math.floor(pop / 6)), task: 'surveiller les frontières' });
  if (c.level >= 2 && assignments.length < Math.max(6, Math.floor(pop / 3))) {
    assignments.push({ role: 'builder', count: Math.min(5, pop), task: 'agrandir le village' });
    assignments.push({ role: 'explorer', count: Math.min(2, pop), task: 'explorer les environs' });
  }
  const remaining = Math.max(0, pop - assignments.reduce((s, a) => s + a.count, 0));
  if (remaining > 0) assignments.push({ role: 'worker', count: remaining, task: 'développer le village' });

  let development = 'assurer les besoins de base de la civilisation';
  if (c.threatened) development = 'renforcer immédiatement les défenses et organiser la protection du territoire';
  else if (c.level >= 5) development = 'développer l architecture et l organisation sociale avancées';
  else if (c.level >= 4) development = 'préparer la puissance militaire et protéger les frontières';
  else if (c.level >= 3) development = 'développer l architecture, les défenses et l expansion territoriale';
  else if (c.level >= 2) development = 'passer au niveau village : agriculture, entrepôts et métiers';

  let diplomacy = 'cautious';
  if (c.threatened) diplomacy = 'hostile';
  else if (c.level >= 3 && (c.contacts ?? 0) > 0) diplomacy = 'trade';

  return {
    priorities: c.threatened ? ['sécurité', 'nourriture', 'défenses'] : ['nourriture', 'ressources', 'construction', 'exploration'],
    assignments,
    development,
    diplomacy,
    source: 'local',
  };
}
