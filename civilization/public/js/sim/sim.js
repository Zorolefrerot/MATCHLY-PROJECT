// ============================================================
//  Sim — cœur de la simulation vive.
//  Boucle de tick, cycle jour/nuit, météo, gestion des clans,
//  stocks (entrepôts réels), exploration, diplomatie, guerre,
//  événements, animaux, progression.
// ============================================================
import { World, WORLD_SIZE, WATER_LEVEL } from '../world/world.js';
import { Pathfinder, STEP } from '../entities/pathfind.js';
import { Character } from '../entities/character.js';
import { Brain } from '../ai/brain.js';
import { ChiefAI } from '../ai/chief.js';
import { generateDialogue } from '../ai/dialogue.js';
import { BuildSystem } from '../build/build.js';
import { createPopulation, CLANS } from '../clans/clans.js';
import { B } from '../world/blocks.js';
import { clamp, dist, makeRng } from '../core/util.js';
import * as THREE from '../../vendor/three.module.js';

const DAY_LENGTH = 240; // secondes de simulation par jour
const POP_CAP = 4; // occupants par maison

export class Sim {
  constructor(seed, scene) {
    this.scene = scene;
    this.world = new World(seed);
    this.spawnPoints = this.world.generate();
    this.people = createPopulation(seed);
    this.characters = new Map();
    this.brains = new Map();
    this.clans = new Map();
    this.farmPlots = this.world.farmPlots ?? new Map();
    this.buildSystem = new BuildSystem(this.world);
    this.farmPlots = this.buildSystem.farmPlots;
    this.world.farmPlots = this.farmPlots;
    this.pathfinder = new Pathfinder(this.world);
    this.history = new HistoryLog();
    this.logs = [];
    this.time = 0;
    this.timeScale = 1; // 0 = pause
    this.dayTime = 0.25; // position dans la journée (0..1)
    this.weather = 'sunny';
    this.weatherTimer = 120;
    this.events = [];
    this.running = true;

    this._initClans();
    this._initCharacters();
    this._initChiefs();

    for (const clan of CLANS) {
      this.log(`La civilisation ${clan.name} s'établit dans le monde.`, 'world');
      this.history.add('founding', {
        clan: clan.name,
        detail: `La civilisation des ${clan.name} est née (${clan.leaderName} à sa tête).`,
      });
    }
  }

  // ---------- initialisation ----------
  _initClans() {
    for (let i = 0; i < CLANS.length; i++) {
      const clan = CLANS[i];
      const spawn = this.spawnPoints[i];
      clan.startPos = spawn;
      this.clans.set(clan.id, {
        clan,
        village: { x: spawn.x, z: spawn.z },
        populationAlive: clan.members.length,
        populationDead: 0,
        storage: {},
        produced: {},
        consumed: {},
        level: 1,
        techPoints: 0,
        morale: 70,
        threatened: false,
        relations: {}, // clanId -> {score, status}
        known: new Set(),
        buildings: [],
        animals: [],
        recentEvents: [],
        recentDecisions: [],
        war: null, // {against, since}
        chiefAlive: true,
      });
      // terre connue autour du village
      const known = this.clans.get(clan.id).known;
      for (let dx = -30; dx <= 30; dx++) {
        for (let dz = -30; dz <= 30; dz++) {
          if (Math.abs(dx) + Math.abs(dz) <= 40) known.add(`${spawn.x + dx},${spawn.z + dz}`);
        }
      }
    }
  }

  _initCharacters() {
    for (const person of this.people) {
      const clan = this.clans.get(person.clanId);
      const spawn = clan.village;
      // position de départ dispersée autour du village
      const rng = makeRng(hashStr(person.name));
      const ang = rng() * Math.PI * 2;
      const r = 3 + rng() * 12;
      let x = Math.round(spawn.x + Math.cos(ang) * r);
      let z = Math.round(spawn.z + Math.sin(ang) * r);
      x = clamp(x, 1, WORLD_SIZE - 2);
      z = clamp(z, 1, WORLD_SIZE - 2);
      person.x = x;
      person.z = z;
      person.y = this.world.getHeight(x, z) + 1;

      const character = new Character(person, clan.clan, this.world);
      character.group.position.set(x, person.y, z);
      this.scene.add(character.group);
      this.characters.set(person.id, character);
      this.brains.set(person.id, new Brain(person, character, this));
      this._placeLabel(character, person);
    }
  }

  _placeLabel(character, person) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 8, 256, 50);
    ctx.fillStyle = '#fff';
    ctx.fillText(person.name, 128, 44);
    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(4, 1, 1);
    sprite.position.y = 2.4;
    character.setLabel(sprite);
    character._labelCanvas = canvas;
    character._labelTex = tex;
  }

  _initChiefs() {
    for (const [cid, state] of this.clans) {
      state.chiefAI = new ChiefAI(state.clan, this);
      const chief = state.clan.members[0];
      chief.role = 'chief';
      // le chef porte un emblème (cape accent) et reste au village
      chief.home = null;
    }
  }

  // ---------- accès ----------
  clanState(cid) {
    return this.clans.get(cid);
  }
  clanName(cid) {
    return this.clans.get(cid)?.clan.name ?? cid;
  }
  buildingById(id) {
    return this.world.buildings.find((b) => b.id === id) ?? null;
  }
  log(text, kind = 'sim') {
    const entry = { at: this.time, text, kind };
    this.logs.push(entry);
    if (this.logs.length > 300) this.logs.shift();
    this.onLog?.(entry);
  }

  // ---------- tick ----------
  tick(dt) {
    if (this.timeScale <= 0 || !this.running) return;
    const sdt = dt * this.timeScale;
    this.time += sdt;

    // jour / nuit
    this.dayTime = (this.dayTime + sdt / DAY_LENGTH) % 1;
    this.isNight = this.dayTime < 0.24 || this.dayTime > 0.76;

    // météo : transitions aléatoires (calmée par le contrôle divin)
    this._updateWeather(sdt);

    // cerveaux
    for (const brain of this.brains.values()) brain.update(sdt, this);

    // chantiers vides : avancement des cultures
    this._updateFarms(sdt);

    // chefs : délibération asynchrone (ne bloque pas le tick)
    for (const state of this.clans.values()) {
      state.chiefAI.deliberationTick(this.time);
    }

    // exploration / contacts / guerre
    this._updateContacts(sdt);
    this._updateWar(sdt);

    // animaux
    this._updateAnimals(sdt);

    // progression
    this._updateProgression(sdt);

    // rappel des besoins des clans
    for (const state of this.clans.values()) {
      state.threatened = !!state.war || this.weather === 'storm' || this.weather === 'thunder';
      if (state.populationAlive === 0) state.chiefAlive = false;
    }
  }

  _updateWeather(sdt) {
    if (this.weatherLocked) return;
    this.weatherTimer -= sdt;
    if (this.weatherTimer <= 0) {
      const roll = Math.random();
      this.weather =
        roll < 0.4 ? 'sunny' :
        roll < 0.6 ? 'cloudy' :
        roll < 0.75 ? 'rain' :
        roll < 0.85 ? 'storm' :
        roll < 0.92 ? 'fog' :
        roll < 0.97 ? 'snow' : 'heat';
      this.weatherTimer = 90 + Math.random() * 120;
      this.log(`Météo : ${WEATHER_NAMES[this.weather]}.`, 'world');
    }
    // conséquences
    if (this.weather === 'rain' || this.weather === 'storm' || this.weather === 'thunder') {
      // remplissage des réserves d'eau + croissance
      for (const [, state] of this.clans) {
        state.storage.water = clamp((state.storage.water ?? 0) + sdt * 0.2, 0, 999);
      }
    }
    if (this.weather === 'storm' || this.weather === 'thunder') {
      // endommage les bâtiments fragiles
      if (Math.random() < sdt * 0.02) {
        for (const b of this.world.buildings) {
          if (b.type === 'shelter' && Math.random() < 0.3) {
            b.hp = clamp((b.hp ?? 100) - 8, 0, 100);
            if (b.hp <= 0) this._damageBuilding(b, 3);
          }
        }
      }
    }
  }

  _updateFarms(sdt) {
    const growthMul =
      this.weather === 'rain' ? 1.6 : this.weather === 'sunny' ? 1.15 : this.weather === 'heat' ? 0.8 : 1;
    for (const plot of this.farmPlots.values()) {
      if (plot.stage === 'growing') {
        plot.stageT += sdt * growthMul * (plot.watered > 20 ? 1 : 0.4);
        if (plot.stageT >= plot.stageNeed) plot.stage = 'mature';
      }
      if (plot.watered > 0) plot.watered = Math.max(0, plot.watered - sdt * 0.5);
    }
  }

  // ---------- besoins du monde ----------
  findWaterSource(x, z) {
    for (let r = 6; r <= 60; r += 4) {
      for (let a = 0; a < 16; a++) {
        const ang = (a / 16) * Math.PI * 2;
        const wx = Math.round(x + Math.cos(ang) * r);
        const wz = Math.round(z + Math.sin(ang) * r);
        if (this.world.getHeight(wx, wz) <= WATER_LEVEL) return { x: wx, z: wz };
      }
    }
    return null;
  }

  findFoodPatch(x, z) {
    for (let r = 3; r <= 40; r += 3) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const px = Math.round(x + Math.cos(ang) * r);
        const pz = Math.round(z + Math.sin(ang) * r);
        const plot = this.farmPlots.get(`${px},${pz}`);
        if (plot && plot.stage === 'mature') return { x: px, z: pz, y: plot.y, kind: 'crop' };
        const plant = (this.world.plants ?? []).find((pl) => pl.x === px && pl.z === pz && pl.kind === 'wild');
        if (plant) return { x: px, z: pz, y: plant.y, kind: 'wildplant' };
      }
    }
    return null;
  }

  findNearestFood(x, z, maxR) {
    for (const plot of this.farmPlots.values()) {
      if (plot.stage === 'mature' && dist(x, z, plot.x, plot.z) < maxR) return { x: plot.x, z: plot.z, y: plot.y, kind: 'crop' };
    }
    return null;
  }

  findFarmlandFor(p) {
    const state = this.clans.get(p.clanId);
    const village = state.village;
    for (const [key, plot] of this.farmPlots) {
      if (plot.stage === 'empty' && dist(p.x, p.z, plot.x, plot.z) < 90) return { x: plot.x, z: plot.z };
    }
    // pas de champ : en créer un près du village (conversion terre → farmland)
    for (let r = 4; r <= 20; r += 2) {
      for (let a = 0; a < 12; a++) {
        const ang = (a / 12) * Math.PI * 2;
        const fx = Math.round(village.x + Math.cos(ang) * r);
        const fz = Math.round(village.z + Math.sin(ang) * r);
        if (!this.world.isWalkable(fx, fz)) continue;
        if (this.world.getBlock(fx, this.world.getHeight(fx, fz), fz) !== B.GRASS) continue;
        if (this.farmPlots.has(`${fx},${fz}`)) continue;
        const y = this.world.getHeight(fx, fz);
        this.world.setBlock(fx, y, fz, B.FARMLAND);
        this.farmPlots.set(`${fx},${fz}`, { stage: 'empty', stageT: 0, stageNeed: 20, watered: 0, y, x: fx, z: fz });
        return { x: fx, z: fz };
      }
    }
    return null;
  }

  nearestWarehouse(x, z) {
    let best = null;
    let bestD = Infinity;
    for (const b of this.world.buildings) {
      if (b.type !== 'warehouse') continue;
      const d = dist(x, z, b.x + b.w / 2, b.z + b.d / 2);
      if (d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  // Suivi production / consommation pour l'interface inventaire.
  clanTrack(cid, res, qty, kind) {
    const st = this.clans.get(cid);
    if (!st) return;
    const target = kind === 'consumed' ? st.consumed : st.produced;
    target[res] = (target[res] ?? 0) + qty;
  }

  // Dépôt des ressources transportées vers l'entrepôt du clan.
  deposit(person, warehouse) {
    for (const [res, qty] of Object.entries(person.inventory)) {
      if (qty <= 0) continue;
      const st = this.clans.get(person.clanId);
      const cap = warehouse.storage.capacity ?? Infinity;
      const used = Object.values(st.storage).reduce((a, b) => a + b, 0);
      const room = Math.max(0, cap - used);
      const move = Math.min(qty, room);
      if (move > 0) {
        st.storage[res] = (st.storage[res] ?? 0) + move;
        warehouse.storage[res] = (warehouse.storage[res] ?? 0) + move;
        this.clanTrack(person.clanId, res, move, 'produced');
        person.inventory[res] = qty - move;
      }
    }
    person.carry = Object.values(person.inventory).reduce((a, b) => a + b, 0);
  }

  // Récupère une ressource du stock du clan vers un personnage.
  withdraw(person, res, qty) {
    const st = this.clans.get(person.clanId);
    const avail = (st.storage[res] ?? 0) - (person.task?.reserved ?? 0);
    const take = Math.min(qty, avail);
    if (take <= 0) return 0;
    st.storage[res] -= take;
    person.inventory[res] = (person.inventory[res] ?? 0) + take;
    person.carry = Object.values(person.inventory).reduce((a, b) => a + b, 0);
    return take;
  }

  // ---------- chantiers / village ----------
  villageAnchor(cid) {
    return this.clanState(cid).village;
  }

  countBuildings(cid) {
    const counts = {};
    for (const b of this.world.buildings) {
      if (b.clanId !== cid) continue;
      counts[b.type] = (counts[b.type] ?? 0) + 1;
    }
    return counts;
  }

  hasOpenSite(cid) {
    return this.buildSystem.hasOpenSite(cid);
  }

  createBuildSite(cid, type, village) {
    return this.buildSystem.createSite(cid, type, village);
  }

  nextBuildSite(person) {
    const site = this.buildSystem.nextSite(person.clanId);
    return site ? { x: site.x, z: site.z } : null;
  }

  doConstructionStep(person, site, dt) {
    this.buildSystem.constructStep(person, site, dt);
    if (site.done) {
      const st = this.clans.get(person.clanId);
      st.buildings.push({ id: site.id, type: site.type });
      this.history.add('construction', {
        clan: st.clan.name,
        detail: `Construction terminée : ${site.typeLabel}.`,
      });
      this.log(`Construction terminée : ${site.typeLabel} des ${st.clan.name}.`, 'build');
      this._assignHomes(person.clanId);
    }
  }

  _assignHomes(cid) {
    const state = this.clans.get(cid);
    const houses = this.world.buildings.filter((b) => b.clanId === cid && b.type === 'house');
    for (const h of houses) {
      if (h.occupants >= POP_CAP) continue;
      for (const m of state.clan.members) {
        if (m.alive && !m.home && dist(m.x, m.z, h.x + h.w / 2, h.z + h.d / 2) < 40) {
          m.home = h.id;
          h.occupants = (h.occupants ?? 0) + 1;
        }
      }
    }
  }

  patrolTarget(person) {
    const state = this.clans.get(person.clanId);
    const v = state.village;
    const ang = Math.random() * Math.PI * 2;
    const r = 18 + Math.random() * 14;
    return { x: v.x + Math.cos(ang) * r, z: v.z + Math.sin(ang) * r };
  }

  exploreTarget(person) {
    const state = this.clanState(person.clanId);
    // direction préférentielle (éloignement du village, prudence selon traits)
    const ang = (person.traits.courage - person.traits.prudence) * Math.PI + Math.random() * 1.2;
    const r = 40 + Math.random() * 60;
    const x = clamp(state.village.x + Math.cos(ang) * r, 2, WORLD_SIZE - 3);
    const z = clamp(state.village.z + Math.sin(ang) * r, 2, WORLD_SIZE - 3);
    return { x, z };
  }

  recordExploration(person, x, z) {
    const state = this.clanState(person.clanId);
    for (let dx = -12; dx <= 12; dx += 6) {
      for (let dz = -12; dz <= 12; dz += 6) {
        state.known.add(`${Math.round(x + dx)},${Math.round(z + dz)}`);
      }
    }
    // découverte d'un autre clan ?
    for (const [otherId, other] of this.clans) {
      if (otherId === person.clanId) continue;
      if (state.relations[otherId]?.status === 'unknown') {
        if (dist(x, z, other.village.x, other.village.z) < 45) {
          this._discoverClan(state, other, person);
        }
      }
    }
  }

  _discoverClan(state, other, discoverer) {
    state.relations[other.clan.id] = { score: 20, status: 'observed' };
    other.relations[state.clan.id] = { score: 20, status: 'observed' };
    this.history.add('discovery', {
      clan: state.clan.name,
      detail: `Les ${state.clan.name} découvrent la civilisation des ${other.clan.name}.`,
    });
    this.log(`Les ${state.clan.name} découvrent les ${other.clan.name}.`, 'world');
    state.recentEvents.unshift({ at: this.time, text: `Découverte des ${other.clan.name}` });
  }

  // ---------- diplomatie ----------
  applyDiplomacyStance(cid, stance) {
    const state = this.clanState(cid);
    for (const [otherId, rel] of Object.entries(state.relations)) {
      if (rel.status === 'unknown' || rel.status === 'war') continue;
      const delta =
        stance === 'peace' ? 4 :
        stance === 'trade' ? 6 :
        stance === 'allied' ? 8 :
        stance === 'hostile' ? -12 : 0;
      rel.score = clamp((rel.score ?? 0) + delta, -100, 100);
      if (rel.score > 60 && rel.status !== 'allied' && rel.status !== 'war') rel.status = 'allied';
      else if (rel.score > 25 && rel.status === 'observed') rel.status = 'trade';
      else if (rel.score > 10 && rel.status === 'observed') rel.status = 'peace';
      if (rel.score < -40 && rel.status !== 'war') this._declareWar(cid, otherId);
    }
  }

  _declareWar(cid, otherId) {
    const a = this.clanState(cid);
    const b = this.clanState(otherId);
    if (a.war || b.war) return;
    a.war = { against: otherId, since: this.time };
    b.war = { against: cid, since: this.time };
    a.relations[otherId].status = 'war';
    b.relations[cid].status = 'war';
    this.history.add('war', {
      clan: a.clan.name,
      detail: `Les ${a.clan.name} déclarent la guerre aux ${b.clan.name}.`,
    });
    this.log(`Guerre déclarée : ${a.clan.name} contre ${b.clan.name}.`, 'war');
  }

  declareWar(cid, otherId) {
    this._declareWar(cid, otherId);
  }

  makePeace(cid, otherId) {
    const a = this.clanState(cid);
    const b = this.clanState(otherId);
    if (!a.war) return;
    a.war = null;
    b.war = null;
    a.relations[otherId].status = 'peace';
    b.relations[cid].status = 'peace';
    a.relations[otherId].score = 30;
    b.relations[cid].score = 30;
    this.history.add('peace', {
      clan: a.clan.name,
      detail: `Paix conclue entre les ${a.clan.name} et les ${b.clan.name}.`,
    });
    this.log(`Paix conclue entre les ${a.clan.name} et les ${b.clan.name}.`, 'world');
  }

  _updateContacts(sdt) {
    // rencontres physiques entre clans (groupes explorateurs)
    for (const [cid, state] of this.clans) {
      for (const member of state.clan.members) {
        if (!member.alive) continue;
        if (member.task?.type !== 'explore' && member.task?.type !== 'harvest') continue;
        for (const [otherId, other] of this.clans) {
          if (otherId === cid) continue;
          if (dist(member.x, member.z, other.village.x, other.village.z) < 35) {
            if (!state.relations[otherId]) {
              this._discoverClan(state, other, member);
            }
          }
        }
      }
    }
  }

  // ---------- guerre ----------
  _updateWar(sdt) {
    for (const [cid, state] of this.clans) {
      if (!state.war) continue;
      const enemy = this.clanState(state.war.against);
      const attackers = state.clan.members.filter((m) => m.alive && m.task?.type !== 'rest');
      const defenders = enemy.clan.members.filter((m) => m.alive);
      // combats quand les groupes sont proches
      for (const a of attackers) {
        let best = null;
        let bestD = 14;
        for (const d of defenders) {
          const dd = dist(a.x, a.z, d.x, d.z);
          if (dd < bestD) {
            bestD = dd;
            best = d;
          }
        }
        if (!best) continue;
        a.task = { type: 'fight', target: { x: best.x, z: best.z } };
        a.state = 'fight';
        const dmgA = (a.stats.combat + (a.inventory.weapon ? 2 : 0)) * 1.1;
        const dmgB = (best.stats.combat + (best.inventory.weapon ? 2 : 0)) * 1.1;
        if (Math.random() < sdt * 0.8) {
          const dA = dmgA * (0.6 + Math.random() * 0.8) * sdt * 3;
          const dB = dmgB * (0.6 + Math.random() * 0.8) * sdt * 3;
          best.stats.health = clamp(best.stats.health - dA, 0, 100);
          a.stats.health = clamp(a.stats.health - dB * 0.7, 0, 100);
          if (best.stats.health <= 0) this.brains.get(best.id)?._die(this);
          if (a.stats.health <= 0) this.brains.get(a.id)?._die(this);
        }
        // dommages aux bâtiments ennemis proches
        for (const b of this.world.buildings) {
          if (b.clanId !== state.war.against) continue;
          if (dist(a.x, a.z, b.x + b.w / 2, b.z + b.d / 2) < 8) {
            b.hp = clamp((b.hp ?? 100) - sdt * 4, 0, 100);
            if (b.hp <= 0) this._damageBuilding(b, 6);
          }
        }
      }
    }
  }

  _damageBuilding(b, amount) {
    this.history.add('destruction', {
      clan: this.clanName(b.clanId),
      detail: `Un bâtiment (${b.type}) est endommagé au point de disparaître.`,
    });
    // détruit des blocks au cœur du bâtiment
    for (let i = 0; i < 8; i++) {
      const dx = Math.floor(Math.random() * b.w);
      const dz = Math.floor(Math.random() * b.d);
      const y = b.y ?? 1;
      // on détruit du haut vers le bas jusqu'à trouver un bloc
      for (let dy = b.h; dy >= 1; dy--) {
        if (this.world.getBlock(b.x + dx, y + dy - 1, b.z + dz) !== B.AIR) {
          this.world.setBlock(b.x + dx, y + dy - 1, b.z + dz, B.AIR);
          break;
        }
      }
    }
    this.world.removeBuilding(b.id);
    this.log(`Un bâtiment des ${this.clanName(b.clanId)} est détruit.`, 'war');
  }

  // ---------- progression ----------
  _updateProgression(sdt) {
    for (const [cid, state] of this.clans) {
      if (state.populationAlive === 0) continue;
      const counts = this.countBuildings(cid);
      const totalBuildings = Object.values(counts).reduce((a, b) => a + b, 0);
      state.techPoints += sdt * 0.05 * (state.morale / 70);
      const need = [0, 40, 120, 260, 480, 800][state.level] ?? 800;
      if (state.techPoints >= need && state.level < 5) {
        state.level += 1;
        state.techPoints = 0;
        this.history.add('advancement', {
          clan: state.clan.name,
          detail: `Les ${state.clan.name} atteignent le niveau ${state.level}.`,
        });
        this.log(`Les ${state.clan.name} atteignent le niveau civilisation ${state.level}.`, 'world');
        state.recentEvents.unshift({ at: this.time, text: `Niveau ${state.level}` });
      }
    }
  }

  // ---------- animaux ----------
  spawnAnimal(species, x, z, count = 1) {
    const animals = [];
    for (let i = 0; i < count; i++) {
      const ax = clamp(Math.round(x + (Math.random() - 0.5) * 8), 2, WORLD_SIZE - 3);
      const az = clamp(Math.round(z + (Math.random() - 0.5) * 8), 2, WORLD_SIZE - 3);
      const animal = {
        id: `animal-${Date.now()}-${i}`,
        species,
        x: ax,
        z: az,
        y: this.world.getHeight(ax, az) + 0.5,
        ang: Math.random() * Math.PI * 2,
        speed: ANIMAL_DEFS[species]?.speed ?? 1.5,
        hunger: 60 + Math.random() * 40,
        group: null,
        state: 'wander',
        timer: Math.random() * 5,
      };
      animal.group = makeAnimalMesh(species, ANIMAL_DEFS[species]);
      animal.group.position.set(ax, animal.y, az);
      this.scene.add(animal.group);
      animals.push(animal);
    }
    this.events.push({ kind: 'animals', animals });
    this.log(`${count} ${species} apparaissent dans le monde.`, 'god');
    return animals;
  }

  _updateAnimals(sdt) {
    const animals = this.events.filter((e) => e.kind === 'animals').flatMap((e) => e.animals);
    for (const a of animals) {
      if (!a.group.parent) continue;
      a.timer -= sdt;
      if (a.timer <= 0) {
        a.timer = 3 + Math.random() * 6;
        const def = ANIMAL_DEFS[a.species];
        if (def.predator) {
          // chasse un personnage proche
          const target = this._nearestCharacterTo(a.x, a.z, 18);
          if (target) a.state = 'hunt';
          else a.state = 'wander';
        } else {
          a.state = Math.random() < 0.3 ? 'graze' : 'wander';
        }
      }
      const def = ANIMAL_DEFS[a.species];
      if (a.state === 'hunt') {
        const target = this._nearestCharacterTo(a.x, a.z, 18);
        if (target) {
          a.ang = Math.atan2(target.z - a.z, target.x - a.x);
          const step = a.speed * sdt;
          a.x += Math.cos(a.ang) * step;
          a.z += Math.sin(a.ang) * step;
          if (dist(a.x, a.z, target.x, target.z) < 1.6) {
            target.stats.health = clamp(target.stats.health - 6, 0, 100);
            if (target.stats.health <= 0) this.brains.get(target.id)?._die(this);
            a.state = 'wander';
          }
        } else {
          a.state = 'wander';
        }
      } else {
        // déplacement aléatoire
        a.ang += (Math.random() - 0.5) * 1.2;
        const step = (a.state === 'graze' ? 0.2 : a.speed) * sdt;
        const nx = a.x + Math.cos(a.ang) * step;
        const nz = a.z + Math.sin(a.ang) * step;
        if (this.world.isWalkable(Math.floor(nx), Math.floor(nz))) {
          a.x = nx;
          a.z = nz;
        }
        a.hunger -= sdt * 0.05;
        if (a.hunger < 10) a.state = 'graze';
      }
      a.y = this.world.getHeight(Math.floor(a.x), Math.floor(a.z)) + 0.5;
      a.group.position.set(a.x, a.y, a.z);
      a.group.rotation.y = a.ang;
    }
  }

  _nearestCharacterTo(x, z, maxR) {
    let best = null;
    let bestD = maxR * maxR;
    for (const person of this.people) {
      if (!person.alive) continue;
      const d = dist(x, z, person.x, person.z);
      if (d < bestD) {
        bestD = d;
        best = person;
      }
    }
    return best;
  }

  nearestCharacter(x, z, maxR, filter) {
    let best = null;
    let bestD = maxR * maxR;
    for (const [id, brain] of this.brains) {
      const p = brain.person;
      if (!p.alive) continue;
      if (filter && !filter({ brain, person: p })) continue;
      const d = dist(x, z, p.x, p.z);
      if (d < bestD) {
        bestD = d;
        best = brain;
      }
    }
    return best;
  }

  generateDialogue(a, b, sim) {
    return generateDialogue(a, b, sim);
  }

  // ---------- contrôles (mode Dieu / administrateur) ----------
  setTimeScale(v) {
    this.timeScale = clamp(v, 0, 8);
  }
  setWeather(w) {
    this.weather = w;
    this.weatherLocked = w === 'locked';
    this.weatherTimer = 600;
  }
  setDayTime(t) {
    this.dayTime = ((t % 1) + 1) % 1;
  }
  healCharacter(id) {
    const p = this.people.find((m) => m.id === id);
    if (p) {
      p.stats.health = 100;
      p.stats.hunger = 100;
      p.stats.water = 100;
      p.stats.energy = 100;
    }
  }
  resurrect(id) {
    const p = this.people.find((m) => m.id === id);
    if (p && !p.alive) {
      p.alive = true;
      p.stats.health = 100;
      p.stats.hunger = 80;
      p.stats.water = 80;
      p.stats.energy = 100;
      const ch = this.characters.get(p.id);
      if (ch) ch.group.visible = true;
      this.clans.get(p.clanId).populationAlive += 1;
      this.history.add('resurrection', { clan: this.clanName(p.clanId), detail: `${p.name} revient dans le monde.` });
    }
  }
  giveResources(cid, resources) {
    const st = this.clanState(cid);
    for (const [res, qty] of Object.entries(resources)) {
      st.storage[res] = (st.storage[res] ?? 0) + qty;
    }
  }
  teleportCharacter(id, x, z) {
    const p = this.people.find((m) => m.id === id);
    if (!p) return;
    p.x = clamp(x, 1, WORLD_SIZE - 2);
    p.z = clamp(z, 1, WORLD_SIZE - 2);
    p.path = null;
    p.task = { type: 'rest' };
  }

  // ---------- état global (UI) ----------
  globalState() {
    const clans = [];
    for (const [cid, state] of this.clans) {
      clans.push({
        id: cid,
        name: state.clan.name,
        leader: state.clan.leaderName,
        populationAlive: state.populationAlive,
        populationDead: state.populationDead,
        level: state.level,
        morale: Math.round(state.morale),
        storage: { ...state.storage },
        buildings: this.countBuildings(cid),
        war: state.war ? state.war.against : null,
        relations: Object.entries(state.relations).map(([withId, r]) => ({
          with: this.clanName(withId),
          status: r.status,
          score: Math.round(r.score),
        })),
        recentDecisions: state.recentDecisions.slice(0, 3),
      });
    }
    const totals = {
      alive: this.people.filter((p) => p.alive).length,
      dead: this.people.filter((p) => !p.alive).length,
    };
    return {
      time: this.time,
      dayTime: this.dayTime,
      weather: this.weather,
      timeScale: this.timeScale,
      totals,
      clans,
    };
  }

  characterState(id) {
    const p = this.people.find((m) => m.id === id);
    if (!p) return null;
    return {
      id: p.id,
      name: p.name,
      clanId: p.clanId,
      clan: this.clanName(p.clanId),
      role: p.role,
      isChief: p.isChief,
      alive: p.alive,
      stats: { ...p.stats },
      inventory: { ...p.inventory },
      carry: p.carry,
      traits: { ...p.traits },
      loyalty: p.loyalty,
      emotional: { mood: Math.round(p.emotional.mood * 100) / 100 },
      task: p.task ? { type: p.task.type, kind: p.task.kind } : null,
      relations: Object.entries(p.relations).slice(0, 12).map(([relId, aff]) => ({
        with: this.people.find((m) => m.id === relId)?.name ?? relId,
        affinity: Math.round(aff),
      })),
      position: { x: Math.round(p.x), z: Math.round(p.z) },
      experience: p.stats.experience,
    };
  }
}

// ---------- historique du monde ----------
export class HistoryLog {
  constructor() {
    this.entries = [];
  }
  add(kind, data) {
    this.entries.push({ at: simTimeRef, kind, ...data });
    if (this.entries.length > 500) this.entries.shift();
  }
  list(limit = 100) {
    return this.entries.slice(-limit).reverse();
  }
}
let simTimeRef = 0;

// ---------- animaux ----------
export const ANIMAL_DEFS = {
  cow: { color: 0xf2f0e6, speed: 1.2, size: [1.2, 0.9, 2] },
  sheep: { color: 0xf5f5f5, speed: 1.6, size: [0.9, 0.8, 1.4] },
  goat: { color: 0xc9c0a8, speed: 2.0, size: [0.8, 0.8, 1.2] },
  horse: { color: 0x8a5a3a, speed: 3.2, size: [1, 1.2, 2.2] },
  dog: { color: 0xb08968, speed: 2.6, size: [0.6, 0.5, 1] },
  cat: { color: 0x9a9a9a, speed: 2.4, size: [0.5, 0.4, 0.9] },
  chicken: { color: 0xffffff, speed: 1.8, size: [0.4, 0.5, 0.5] },
  pig: { color: 0xf0b8c0, speed: 1.4, size: [1, 0.7, 1.6] },
  deer: { color: 0xb08154, speed: 3.4, size: [0.9, 1.1, 1.8] },
  rabbit: { color: 0xd8c8b0, speed: 2.8, size: [0.4, 0.4, 0.7] },
  wolf: { color: 0x6a6a72, speed: 3.0, predator: true, size: [0.8, 0.7, 1.6] },
  bear: { color: 0x5a4632, speed: 2.4, predator: true, size: [1.3, 1.2, 2] },
  fish: { color: 0x6aa0d0, speed: 1.0, size: [0.5, 0.3, 0.8] },
  bird: { color: 0x4a6a90, speed: 4.0, size: [0.4, 0.4, 0.6] },
};

export function makeAnimalMesh(species, def) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(def.size[0], def.size[1], def.size[2]),
    new THREE.MeshLambertMaterial({ color: def.color })
  );
  body.position.y = def.size[1] / 2;
  g.add(body);
  if (species === 'cow' || species === 'horse' || species === 'deer' || species === 'goat') {
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.4, 0.5),
      new THREE.MeshLambertMaterial({ color: def.color })
    );
    head.position.set(0, def.size[1] * 0.8, def.size[2] / 2 + 0.2);
    g.add(head);
  }
  if (species === 'wolf' || species === 'bear' || species === 'dog') {
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 0.4, 0.5),
      new THREE.MeshLambertMaterial({ color: def.color })
    );
    head.position.set(0, def.size[1] * 0.75, def.size[2] / 2 + 0.15);
    g.add(head);
  }
  return g;
}

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const WEATHER_NAMES = {
  sunny: 'soleil',
  cloudy: 'ciel nuageux',
  rain: 'pluie légère',
  storm: 'tempête',
  thunder: 'orage',
  fog: 'brouillard',
  snow: 'neige',
  heat: 'canicule',
  normal: 'temps normal',
};
