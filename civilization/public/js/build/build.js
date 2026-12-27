// ============================================================
//  BuildSystem — construction et destruction réelles dans le monde.
//  Plans de bâtiments, chantiers (pose block par block), parcelles
//  agricoles, matériaux consommés depuis les stocks réels.
// ============================================================
import { B } from '../world/blocks.js';
import { uid, clamp } from '../core/util.js';

// Matériau brut requis par type de bloc de construction
export const BLOCK_COST = {
  [B.PLANK]: { wood: 1 },
  [B.GLASS]: { sand: 2 },
  [B.DOOR]: { wood: 2 },
  [B.TORCH]: { wood: 1, coal: 1 },
  [B.STONE_BRICK]: { stone: 1 },
  [B.LOG]: { wood: 1 },
};

// Plans : liste de blocs relatifs à l'ancre (coin inférieur arrière)
const PLANS = {
  shelter: {
    label: 'abri', w: 3, d: 3, h: 2,
    blocks: [
      { dx: 0, dy: 0, dz: 0, t: B.PLANK }, { dx: 1, dy: 0, dz: 0, t: B.PLANK }, { dx: 2, dy: 0, dz: 0, t: B.PLANK },
      { dx: 0, dy: 0, dz: 1, t: B.PLANK }, { dx: 2, dy: 0, dz: 1, t: B.PLANK },
      { dx: 0, dy: 0, dz: 2, t: B.PLANK }, { dx: 1, dy: 0, dz: 2, t: B.PLANK }, { dx: 2, dy: 0, dz: 2, t: B.PLANK },
      { dx: 1, dy: 0, dz: 1, t: B.DOOR },
      { dx: 0, dy: 1, dz: 0, t: B.PLANK }, { dx: 2, dy: 1, dz: 0, t: B.PLANK },
      { dx: 0, dy: 1, dz: 1, t: B.PLANK }, { dx: 2, dy: 1, dz: 1, t: B.PLANK },
      { dx: 0, dy: 1, dz: 2, t: B.PLANK }, { dx: 2, dy: 1, dz: 2, t: B.PLANK },
      { dx: 0, dy: 1, dz: 1, t: B.PLANK, roof: true }, { dx: 1, dy: 1, dz: 1, t: B.PLANK, roof: true }, { dx: 2, dy: 1, dz: 1, t: B.PLANK, roof: true },
      { dx: 1, dy: 2, dz: 1, t: B.TORCH },
    ],
  },
  house: {
    label: 'maison', w: 5, d: 5, h: 3,
    blocks: (() => {
      const out = [];
      // murs perimetre + separateur, porte, vitres, toit, torche
      for (let dx = 0; dx < 5; dx++) {
        for (let dy = 0; dy < 3; dy++) {
          if (dx === 2 && dy === 0) { out.push({ dx, dy, dz: 0, t: B.DOOR }); continue; }
          out.push({ dx, dy, dz: 0, t: dx === 1 || dx === 3 ? B.GLASS : B.PLANK });
          out.push({ dx, dy, dz: 4, t: B.PLANK });
        }
      }
      for (let dz = 0; dz < 5; dz++) {
        for (let dy = 0; dy < 3; dy++) {
          if (dz === 2 && dy === 0) { out.push({ dx: 0, dy, dz, t: B.DOOR }); continue; }
          out.push({ dx: 0, dy, dz, t: dz === 1 || dz === 3 ? B.GLASS : B.PLANK });
          out.push({ dx: 4, dy, dz, t: B.PLANK });
        }
      }
      for (let dx = 0; dx < 5; dx++) for (let dz = 0; dz < 5; dz++) out.push({ dx, dy: 3, dz, t: B.PLANK, roof: true });
      out.push({ dx: 2, dy: 1, dz: 1, t: B.TORCH });
      return out;
    })(),
  },
  warehouse: {
    label: 'entrepôt', w: 4, d: 4, h: 3,
    blocks: (() => {
      const out = [];
      for (let dx = 0; dx < 4; dx++) for (let dy = 0; dy < 3; dy++) {
        out.push({ dx, dy, dz: 0, t: dx === 1 ? B.GLASS : B.PLANK });
        out.push({ dx, dy, dz: 3, t: B.PLANK });
      }
      for (let dz = 0; dz < 4; dz++) for (let dy = 0; dy < 3; dy++) {
        out.push({ dx: 0, dy, dz, t: B.PLANK });
        out.push({ dx: 3, dy, dz, t: B.PLANK });
      }
      out.push({ dx: 1, dy: 3, dz: 1, t: B.PLANK, roof: true }, { dx: 2, dy: 3, dz: 1, t: B.PLANK, roof: true });
      out.push({ dx: 1, dy: 3, dz: 2, t: B.PLANK, roof: true }, { dx: 2, dy: 3, dz: 2, t: B.PLANK, roof: true });
      out.push({ dx: 1, dy: 1, dz: 1, t: B.TORCH });
      return out;
    })(),
  },
  watchtower: {
    label: 'tour de surveillance', w: 2, d: 2, h: 5,
    blocks: (() => {
      const out = [];
      for (let dy = 0; dy < 5; dy++) {
        out.push({ dx: 0, dy, dz: 0, t: B.PLANK });
        out.push({ dx: 1, dy, dz: 0, t: B.PLANK });
        out.push({ dx: 0, dy, dz: 1, t: B.PLANK });
        out.push({ dx: 1, dy, dz: 1, t: dy === 4 ? B.GLASS : B.PLANK });
      }
      for (let dx = 0; dx < 2; dx++) for (let dz = 0; dz < 2; dz++) out.push({ dx, dy: 5, dz, t: B.PLANK, roof: true });
      out.push({ dx: 0, dy: 2, dz: 0, t: B.TORCH });
      return out;
    })(),
  },
  wall: {
    label: 'muret de défense', w: 8, d: 1, h: 2,
    blocks: (() => {
      const out = [];
      for (let dx = 0; dx < 8; dx++) for (let dy = 0; dy < 2; dy++) out.push({ dx, dy, dz: 0, t: B.STONE_BRICK });
      return out;
    })(),
  },
  fort: {
    label: 'fortification', w: 6, d: 6, h: 3,
    blocks: (() => {
      const out = [];
      for (let dx = 0; dx < 6; dx++) for (let dy = 0; dy < 3; dy++) {
        out.push({ dx, dy, dz: 0, t: dx === 2 && dy === 0 ? B.DOOR : B.STONE_BRICK });
        out.push({ dx, dy, dz: 5, t: B.STONE_BRICK });
      }
      for (let dz = 0; dz < 6; dz++) for (let dy = 0; dy < 3; dy++) {
        out.push({ dx: 0, dy, dz, t: B.STONE_BRICK });
        out.push({ dx: 5, dy, dz, t: B.STONE_BRICK });
      }
      for (let dx = 0; dx < 6; dx++) for (let dz = 0; dz < 6; dz++) out.push({ dx, dy: 3, dz, t: B.STONE_BRICK, roof: true });
      out.push({ dx: 1, dy: 1, dz: 1, t: B.TORCH }, { dx: 4, dy: 1, dz: 4, t: B.TORCH });
      return out;
    })(),
  },
  hall: {
    label: 'bâtiment communautaire', w: 7, d: 7, h: 4,
    blocks: (() => {
      const out = [];
      for (let dx = 0; dx < 7; dx++) for (let dy = 0; dy < 4; dy++) {
        out.push({ dx, dy, dz: 0, t: dx === 3 && dy === 0 ? B.DOOR : dx === 2 || dx === 4 ? B.GLASS : B.PLANK });
        out.push({ dx, dy, dz: 6, t: B.PLANK });
      }
      for (let dz = 0; dz < 7; dz++) for (let dy = 0; dy < 4; dy++) {
        out.push({ dx: 0, dy, dz, t: B.PLANK });
        out.push({ dx: 6, dy, dz, t: B.PLANK });
      }
      for (let dx = 0; dx < 7; dx++) for (let dz = 0; dz < 7; dz++) out.push({ dx, dy: 4, dz, t: B.PLANK, roof: true });
      out.push({ dx: 3, dy: 2, dz: 3, t: B.TORCH }, { dx: 2, dy: 2, dz: 2, t: B.TORCH }, { dx: 4, dy: 2, dz: 4, t: B.TORCH });
      return out;
    })(),
  },
};

export class BuildSystem {
  constructor(world) {
    this.world = world;
    this.sites = []; // chantiers en cours
    this.farmPlots = new Map(); // "x,z" -> {stage, stageT, stageNeed, watered, y}
  }

  hasOpenSite(clanId) {
    return this.sites.some((s) => s.clanId === clanId && !s.done);
  }

  nextSite(clanId) {
    return this.sites.find((s) => s.clanId === clanId && !s.done) || null;
  }

  // Crée un chantier près de l'ancre du village.
  createSite(clanId, type, village) {
    const plan = PLANS[type];
    if (!plan) return null;
    const anchor = this._findAnchor(plan, village);
    if (!anchor) return null;
    const site = {
      id: uid('site'),
      clanId,
      type,
      typeLabel: plan.label,
      x: anchor.x,
      z: anchor.z,
      baseY: anchor.y,
      w: plan.w,
      d: plan.d,
      h: plan.h,
      blocks: plan.blocks.map((b) => ({ ...b, placed: false })),
      progress: 0,
      done: false,
    };
    this.sites.push(site);
    if (type === 'farm') this._createFarmArea(site, anchor);
    return site;
  }

  _findAnchor(plan, village) {
    const world = this.world;
    // recherche en spirale autour du village
    for (let r = 4; r <= 24; r += 2) {
      for (let a = 0; a < 32; a++) {
        const ang = (a / 32) * Math.PI * 2;
        const x = Math.round(village.x + Math.cos(ang) * r);
        const z = Math.round(village.z + Math.sin(ang) * r);
        if (x < 2 || z < 2 || x + plan.w > world.WORLD_SIZE_REF - 2 || z + plan.d > world.WORLD_SIZE_REF - 2) continue;
        // terrain plat et traversable
        const h0 = world.getHeight(x, z);
        if (h0 <= 22 || !world.isWalkable(x, z)) continue;
        let ok = true;
        for (let dx = 0; dx < plan.w && ok; dx++) {
          for (let dz = 0; dz < plan.d && ok; dz++) {
            const h = world.getHeight(x + dx, z + dz);
            if (Math.abs(h - h0) > 1.5 || !world.isWalkable(x + dx, z + dz)) ok = false;
            if (world.buildingAt(x + dx, z + dz)) ok = false;
            if (this.farmPlots.has(`${x + dx},${z + dz}`)) ok = false;
          }
        }
        if (ok) return { x, z, y: h0 };
      }
    }
    return null;
  }

  _createFarmArea(site, anchor) {
    // convertit une zone en parcelles de culture
    for (let dx = 0; dx < 3; dx++) {
      for (let dz = 0; dz < 3; dz++) {
        const x = anchor.x + dx;
        const z = anchor.z + dz;
        const y = anchor.y;
        this.world.setBlock(x, y, z, B.FARMLAND);
        this.farmPlots.set(`${x},${z}`, { stage: 'empty', stageT: 0, stageNeed: 20, watered: 0, y, x, z });
      }
    }
  }

  // Un personnage pose le prochain bloc du chantier.
  constructStep(person, site, dt) {
    if (site.done) return;
    const block = (site.blocks ?? []).find((b) => !b.placed);
    if (!block) {
      this.completeSite(site);
      return;
    }
    // vérifie la disponibilité du matériau dans l'inventaire
    const cost = BLOCK_COST[block.t];
    if (cost) {
      for (const [res, qty] of Object.entries(cost)) {
        if ((person.inventory[res] ?? 0) < qty) {
          if (person.task) person.task.needMaterial = res; // le sim renvoie au dépôt
          return;
        }
      }
      for (const [res, qty] of Object.entries(cost)) {
        person.inventory[res] -= qty;
        person.carry = Object.values(person.inventory).reduce((a, b) => a + b, 0);
      }
    }
    const wx = site.x + block.dx;
    const wy = site.baseY + block.dy;
    const wz = site.z + block.dz;
    if (this.world.getBlock(wx, wy, wz) !== B.AIR) {
      block.placed = true; // sol déjà occupé (terrain) : on passe
      return this.constructStep(person, site, dt);
    }
    this.world.setBlock(wx, wy, wz, block.t);
    block.placed = true;
    site.progress = site.blocks.filter((b) => b.placed).length / site.blocks.length;
  }

  completeSite(site) {
    if (site.done) return;
    site.done = true;
    this.sites = this.sites.filter((s) => s !== site);
    const world = this.world;
    if (site.type === 'farm') {
      world.addBuilding({
        id: uid('bld'), type: 'farm', clanId: site.clanId,
        x: site.x, z: site.z, w: 3, d: 3, h: 1, hp: 60,
      });
      return;
    }
    const storage = {};
    if (site.type === 'warehouse') {
      storage.capacity = 400;
    }
    world.addBuilding({
      id: uid('bld'), type: site.type, clanId: site.clanId,
      x: site.x, z: site.z, w: site.w, d: site.d, h: site.h, hp: site.type === 'fort' ? 150 : 100,
      storage,
    });
  }

  // Détruit un bloc (destruction / récolte par le joueur ou les personnages)
  destroyBlock(x, y, z) {
    const t = this.world.getBlock(x, y, z);
    if (t === B.AIR) return null;
    this.world.setBlock(x, y, z, B.AIR);
    return t;
  }
}
