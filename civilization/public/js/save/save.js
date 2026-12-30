// ============================================================
//  SaveStore — persistance durable côté navigateur (IndexedDB).
//  Render free n'a pas de disque persistant : les sauvegardes
//  vivent dans le navigateur, fiables et indépendantes du serveur.
// ============================================================
import { makeAnimalMesh } from '../sim/sim.js';

const DB_NAME = 'ai-civilization-3d';
const DB_VERSION = 1;
const STORE = 'saves';

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export class SaveStore {
  async list() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => {
        db.close();
        resolve(
          (req.result || [])
            .map((s) => ({ id: s.id, name: s.name, at: s.at, size: (s.data ? s.data.length : 0) }))
            .sort((a, b) => b.at - a.at)
        );
      };
      req.onerror = () => reject(req.error);
    });
  }

  async save(name, data) {
    const db = await openDb();
    const record = { id: `save-${Date.now()}`, name, at: Date.now(), data };
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve(record.id);
      };
      tx.onerror = () => reject(tx.error);
    });
  }

  async load(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readonly');
      const req = tx.objectStore(STORE).get(id);
      req.onsuccess = () => {
        db.close();
        resolve(req.result ?? null);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async remove(id) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => reject(tx.error);
    });
  }
}

// ---------- sérialisation de la simulation ----------
export function serializeSim(sim) {
  const people = sim.people.map((p) => {
    const { task, path, ...rest } = p;
    return rest;
  });
  const clans = {};
  for (const [cid, state] of sim.clans) {
    clans[cid] = {
      village: state.village,
      populationAlive: state.populationAlive,
      populationDead: state.populationDead,
      storage: state.storage,
      level: state.level,
      techPoints: state.techPoints,
      morale: state.morale,
      threatened: state.threatened,
      relations: state.relations,
      known: [...state.known],
      recentEvents: state.recentEvents,
      recentDecisions: state.recentDecisions,
      war: state.war,
      chiefAlive: state.chiefAlive,
    };
  }
  return {
    version: 1,
    seed: sim.world.seed,
    time: sim.time,
    dayTime: sim.dayTime,
    weather: sim.weather,
    timeScale: sim.timeScale,
    world: sim.world.serialize(),
    people,
    clans,
    farmPlots: [...sim.farmPlots.entries()].map(([k, v]) => [k, v]),
    sites: sim.buildSystem.sites.map((s) => ({ ...s, blocks: s.blocks.map((b) => ({ ...b })) })),
    history: sim.history.entries.slice(-200),
    animals: sim.events
      .filter((e) => e.kind === 'animals')
      .flatMap((e) => e.animals)
      .filter((a) => a.group?.parent)
      .map((a) => ({ id: a.id, species: a.species, x: a.x, z: a.z, y: a.y, ang: a.ang, hunger: a.hunger, state: a.state, timer: a.timer })),
  };
}

export function deserializeSim(sim, data) {
  sim.world.load(data.world);
  sim.time = data.time ?? 0;
  sim.dayTime = data.dayTime ?? 0.25;
  sim.weather = data.weather ?? 'sunny';
  sim.timeScale = data.timeScale ?? 1;

  for (const [cid, state] of sim.clans) {
    const s = data.clans[cid];
    if (!s) continue;
    state.village = s.village;
    state.populationAlive = s.populationAlive;
    state.populationDead = s.populationDead;
    state.storage = s.storage ?? {};
    state.level = s.level ?? 1;
    state.techPoints = s.techPoints ?? 0;
    state.morale = s.morale ?? 70;
    state.relations = s.relations ?? {};
    state.known = new Set(s.known ?? []);
    state.recentEvents = s.recentEvents ?? [];
    state.recentDecisions = s.recentDecisions ?? [];
    state.war = s.war ?? null;
    state.chiefAlive = s.chiefAlive ?? true;
  }

  // personnages
  for (const p of sim.people) {
    const saved = (data.people ?? []).find((m) => m.id === p.id);
    if (!saved) continue;
    Object.assign(p, saved);
    p.task = null;
    p.path = null;
  }
  // re-placement des modèles 3D
  for (const person of sim.people) {
    const ch = sim.characters.get(person.id);
    if (!ch) continue;
    ch.group.position.set(person.x, person.y, person.z);
    ch.group.visible = person.alive;
  }

  // parcelles agricoles et chantiers
  sim.farmPlots.clear();
  for (const [k, v] of data.farmPlots ?? []) sim.farmPlots.set(k, v);
  sim.world.farmPlots = sim.farmPlots;
  sim.buildSystem.sites = (data.sites ?? []).map((s) => ({
    ...s,
    blocks: (s.blocks ?? []).map((b) => ({
      ...b,
      placed: sim.world.getBlock(s.x + b.dx, s.baseY + b.dy, s.z + b.dz) !== 0,
    })),
    done: false,
  }));

  // historique
  sim.history.entries = data.history ?? [];

  // animaux
  sim.events = sim.events.filter((e) => e.kind !== 'animals');
  for (const a of data.animals ?? []) {
    const group = makeAnimalMesh(a.species);
    if (group) {
      a.group = group;
      group.position.set(a.x, a.y, a.z);
      group.rotation.y = a.ang;
      sim.scene.add(group);
      sim.events.push({ kind: 'animals', animals: [a] });
    }
  }
}
