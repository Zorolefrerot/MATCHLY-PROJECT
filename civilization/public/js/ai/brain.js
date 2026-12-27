// ============================================================
//  Brain — intelligence comportementale locale d'un personnage.
//  Gestion des besoins (faim/eau/énergie/santé), exécution des
//  tâches (récolte, construction, agriculture, garde, exploration),
//  déplacements par pathfinding, dialogues contextuels.
// ============================================================
import { dist, clamp } from '../core/util.js';
import { B } from '../world/blocks.js';
import { WATER_LEVEL } from '../world/world.js';

const TASK_SPEED = { walk: 1, run: 1.9 };

export class Brain {
  constructor(person, character, sim) {
    this.person = person;
    this.character = character;
    this.sim = sim;
    this.world = sim.world;
    this.pathfinder = sim.pathfinder;
    this.walkPhase = 0;
    this._moving = false;
    this._lastDialogueAt = -9999;
    this._patrolDir = Math.random() < 0.5 ? 1 : -1;
  }

  // ---------- besoins ----------
  updateNeeds(dt, sim) {
    const p = this.person;
    if (!p.alive) return;
    const working = p.task && p.task.type !== 'rest' && p.task.type !== 'eat';
    const activityMult = working ? 1.5 : 1;
    const weather = sim.weather;

    // faim
    p.stats.hunger -= dt * 0.16 * activityMult * sim.timeScale;
    // eau : plus forte avec la chaleur
    const heat = weather === 'heat' ? 2.2 : weather === 'sunny' || weather === 'cloudy' ? 1.1 : 0.8;
    p.stats.water -= dt * 0.14 * heat * activityMult * sim.timeScale;

    // énergie
    if (p.task && p.task.type === 'rest') {
      p.stats.energy = clamp(p.stats.energy + dt * 2.2 * sim.timeScale, 0, 100);
      if (sim.isNight) p.stats.energy = clamp(p.stats.energy + dt * 4.5 * sim.timeScale, 0, 100);
    } else if (p.task && p.task.type === 'eat') {
      p.stats.hunger = clamp(p.stats.hunger + dt * 12 * sim.timeScale, 0, 100);
    } else {
      p.stats.energy -= dt * 0.03 * activityMult * sim.timeScale;
    }

    // santé
    if (p.stats.hunger < 10) p.stats.health -= dt * 0.25 * sim.timeScale;
    if (p.stats.water < 10) p.stats.health -= dt * 0.3 * sim.timeScale;
    if (p.stats.energy < 5 && working) p.stats.health -= dt * 0.1 * sim.timeScale;
    if (p.stats.hunger > 40 && p.stats.water > 40 && p.stats.energy > 30 && !p.invincible) {
      p.stats.health = clamp(p.stats.health + dt * 0.4 * sim.timeScale, 0, 100);
    }
    p.stats.hunger = clamp(p.stats.hunger, 0, 100);
    p.stats.water = clamp(p.stats.water, 0, 100);
    p.stats.energy = clamp(p.stats.energy, 0, 100);

    if (p.stats.health <= 0 && !p.invincible) this._die(sim);
  }

  _die(sim) {
    const p = this.person;
    p.alive = false;
    p.state = 'dead';
    sim.history.add('mort', {
      clan: p.clanId,
      name: p.name,
      detail: `${p.name} de la civilisation ${sim.clanName(p.clanId)} est mort.`,
    });
    sim.clanState(p.clanId).morale = clamp(sim.clanState(p.clanId).morale - 8, 0, 100);
    sim.log(`${p.name} (${sim.clanName(p.clanId)}) est mort.`, 'death');
    if (this.character) this.character.group.visible = false;
    this.sim.onCharacterDied?.(p);
  }

  // ---------- cycles ----------
  update(dt, sim) {
    const p = this.person;
    if (!p.alive) return;
    this.updateNeeds(dt, sim);

    // Survie prioritaire : chercher de la nourriture / de l'eau
    if (p.stats.hunger < 25 && !(p.task && (p.task.type === 'eat' || p.task.type === 'forage' || p.task.type === 'farm'))) {
      this.assignTask({ type: 'forage' });
    }
    if (p.stats.water < 25 && !(p.task && (p.task.type === 'drink' || p.task.type === 'fetch' && p.task.res === 'water'))) {
      this.assignTask({ type: 'fetch', res: 'water' });
    }

    if (sim.isNight && p.stats.energy < 20 && !(p.task && (p.task.type === 'rest' || p.task.type === 'guard'))) {
      this.assignTask({ type: 'rest' });
    }

    this._executeTask(dt, sim);
    this._moveAlongPath(dt, sim);
    this._maybeDialogue(dt, sim);

    // mise à jour de l'animation
    const speed = this._moving ? TASK_SPEED[p.state === 'run' ? 'run' : 'walk'] : 0;
    this.character.updateAnim(dt, this._moving ? (p.state === 'run' ? 'run' : 'walk') : this._activityAnim(p), speed);
  }

  _activityAnim(p) {
    if (!p.task) return 'idle';
    switch (p.task.type) {
      case 'harvest': return 'harvest';
      case 'build': return 'build';
      case 'farm': return 'farm';
      case 'fight': return 'fight';
      case 'carry': return 'carry';
      case 'rest': return 'rest';
      default: return 'idle';
    }
  }

  // ---------- tâches ----------
  // Cherche une ressource récoltable proche : arbre, minerai/roche, plante sauvage.
  // La ressource la plus proche (dans un rayon raisonnable) est assignée à
  // task.target, attendu par _doHarvest.
  _findHarvestTarget(task, sim) {
    const p = this.person;
    const world = sim.world;
    const maxR = 48;
    let best = null;
    let bestDist = maxR * maxR;

    const consider = (cand) => {
      if (!cand) return;
      const d = dist(p.x, p.z, cand.x, cand.z);
      if (d <= 2.0) return; // déjà là, pas besoin de re-cibler
      if (d < bestDist) {
        bestDist = d;
        best = cand;
      }
    };

    // 1) arbres (world.trees : {x,y,z,height,stage})
    for (const tr of world.trees) {
      if (tr.stage < 3) continue;
      consider({ x: tr.x, y: tr.y, z: tr.z, res: 'wood', kind: 'tree', height: tr.height });
    }

    // 2) plantes sauvages (world.plants : {x,y,z,stage,kind})
    for (const pl of world.plants) {
      if (pl.kind !== 'wild' || pl.stage < 2) continue;
      consider({ x: pl.x, y: pl.y, z: pl.z, res: 'food', kind: 'plant' });
    }

    // 3) roches et minerais : scan de la surface autour du personnage
    // (minerai d'abord, puis roche brute)
    for (let r = 3; r <= maxR; r += 3) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2 + r * 0.11;
        const wx = Math.round(p.x + Math.cos(ang) * r);
        const wz = Math.round(p.z + Math.sin(ang) * r);
        const wy = world.getHeight(wx, wz);
        for (const [type, res, kind] of [
          [B.COAL, 'coal', 'ore'],
          [B.IRON, 'iron', 'ore'],
          [B.GOLD, 'gold', 'ore'],
          [B.STONE, 'stone', 'rock'],
        ]) {
          if (world.getBlock(wx, wy, wz) === type) {
            consider({ x: wx, y: wy, z: wz, res, kind });
            break;
          }
        }
      }
      if (best) break;
    }

    if (best) task.target = best;
  }

  assignTask(task) {
    const p = this.person;
    if (!p.alive) return;
    if (p.task && p.task.type === 'fight') return; // ne pas interrompre un combat
    p.task = { ...task, path: null, targetPos: null };
    p.state = 'idle';
  }

  _executeTask(dt, sim) {
    const p = this.person;
    const task = p.task;
    if (!task) return;
    const workRate = dt * sim.timeScale * (1 + (p.stats.energy < 20 ? -0.5 : 0));

    switch (task.type) {
      case 'harvest': {
        // récolte la ressource ciblée (arbre/rocher/minerai/plante)
        if (!task.target) {
          this._findHarvestTarget(task, sim);
          if (!task.target) return this.assignTask({ type: 'explore' });
        }
        if (dist(p.x, p.z, task.target.x, task.target.z) > 2.2) return;
        if (task.work === undefined) task.work = 0;
        task.work += workRate;
        const skill = p.stats.harvest;
        const needed = 3.5 / (0.5 + skill * 0.15);
        if (task.work >= needed) {
          task.work = 0;
          this._doHarvest(task, sim);
        }
        break;
      }
      case 'fetch': {
        // aller chercher de l'eau (rivière/lac) puis déposer
        if (!task.target) {
          task.target = sim.findWaterSource(p.x, p.z);
          if (!task.target) return this.assignTask({ type: 'rest' });
        }
        if (dist(p.x, p.z, task.target.x, task.target.z) > 2.5) return;
        if (p.stats.water < 95) {
          p.stats.water = clamp(p.stats.water + 40, 0, 100);
          sim.log(`${p.name} se désaltère.`, 'sim');
        }
        this.assignTask({ type: 'rest' });
        break;
      }
      case 'forage': {
        // chercher de la nourriture sauvage puis manger
        if (!task.target) {
          const food = sim.findFoodPatch(p.x, p.z);
          if (!food) {
            // pas de nourriture → essayer de chasser ou de récolter des fruits
            task.target = sim.findNearestFood(p.x, p.z, 60);
          } else task.target = food;
          if (!task.target) return this.assignTask({ type: 'explore' });
        }
        if (dist(p.x, p.z, task.target.x, task.target.z) > 2.5) return;
        if (task.work === undefined) task.work = 0;
        task.work += workRate;
        if (task.work >= 2.5) {
          task.work = 0;
          if (task.target.kind === 'wildplant') {
            this.world.setBlock(task.target.x, task.target.y, task.target.z, B.AIR);
            sim.world.plants = sim.world.plants.filter((pl) => !(pl.x === task.target.x && pl.z === task.target.z));
            this._give(p, 'food', 3 + Math.floor(Math.random() * 3));
            this._give(p, 'seed', 1 + Math.floor(Math.random() * 2));
          } else if (task.target.kind === 'crop') {
            this._harvestCrop(task.target, sim);
          }
          this.assignTask({ type: 'eat' });
        }
        break;
      }
      case 'eat': {
        const food = p.inventory.food ?? 0;
        if (food > 0) {
          p.inventory.food -= 1;
          this.sim.clanTrack(p.clanId, 'food', 1, 'consumed');
          p.stats.hunger = clamp(p.stats.hunger + dt * 9 * sim.timeScale, 0, 100);
          p.carry = Object.values(p.inventory).reduce((a, b) => a + b, 0);
        }
        if (p.stats.hunger > 85) {
          this.assignTask(this.sim.clanAI.giveIdleTask(p));
        }
        break;
      }
      case 'farm': {
        // cultiver le champ attribué
        if (!task.target) {
          task.target = sim.findFarmlandFor(p, sim);
          if (!task.target) return this.assignTask({ type: 'forage' });
        }
        if (dist(p.x, p.z, task.target.x, task.target.z) > 2.5) return;
        const plot = sim.farmPlots.get(`${task.target.x},${task.target.z}`);
        if (!plot) return;
        if (plot.stage === 'empty') {
          if ((p.inventory.seeds ?? 0) > 0) {
            p.inventory.seeds -= 1;
            plot.stage = 'seed';
            plot.stageT = 0;
            sim.log(`${p.name} plante des graines.`, 'sim');
          } else return this.assignTask({ type: 'forage' });
        } else {
          plot.watered = Math.min(100, (plot.watered ?? 0) + workRate * 12);
          if (plot.stage === 'growing') {
            plot.stageT += workRate * (sim.weather === 'rain' ? 2.2 : sim.weather === 'sunny' ? 1.2 : 1);
            if (plot.stageT >= plot.stageNeed) {
              plot.stage = 'mature';
            }
          }
        }
        break;
      }
      case 'build': {
        if (!task.target) {
          task.target = sim.nextBuildSite(p);
          if (!task.target) return this.assignTask(this.sim.clanAI.giveIdleTask(p));
        }
        if (dist(p.x, p.z, task.target.x, task.target.z) > 3.5) return;
        sim.doConstructionStep(p, task.target, dt);
        break;
      }
      case 'carry': {
        // déposer le matériel à l'entrepôt
        const wh = sim.nearestWarehouse(p.x, p.z);
        if (!wh) return this.assignTask(this.sim.clanAI.giveIdleTask(p));
        if (dist(p.x, p.z, wh.x + wh.w / 2, wh.z + wh.d / 2) > 3) return;
        sim.deposit(p, wh);
        this.assignTask(this.sim.clanAI.giveIdleTask(p));
        break;
      }
      case 'guard': {
        // patrouille autour du village
        if (!task.target) task.target = sim.patrolTarget(p);
        if (!task.target) return;
        if (dist(p.x, p.z, task.target.x, task.target.z) < 2) {
          task.cooldown = (task.cooldown ?? 0) - dt;
          if (task.cooldown <= 0) {
            task.target = sim.patrolTarget(p);
            task.cooldown = 6 + Math.random() * 8;
          }
        }
        break;
      }
      case 'explore': {
        if (!task.target) {
          task.target = sim.exploreTarget(p);
          if (!task.target) return this.assignTask(this.sim.clanAI.giveIdleTask(p));
        }
        if (dist(p.x, p.z, task.target.x, task.target.z) < 3) {
          sim.recordExploration(p, task.target.x, task.target.z);
          this.assignTask(this.sim.clanAI.giveIdleTask(p));
        }
        break;
      }
      case 'rest': {
        const home = p.home ? sim.buildingById(p.home) : null;
        if (home && dist(p.x, p.z, home.x + home.w / 2, home.z + home.d / 2) > 6) {
          task.target = { x: home.x + home.w / 2, z: home.z + home.d / 2 };
        }
        if (p.stats.energy > 95 && sim.isDay) this.assignTask(this.sim.clanAI.giveIdleTask(p));
        break;
      }
      case 'fight': {
        // le combat est géré par le système de guerre (sim.updateWar)
        break;
      }
    }
  }

  _doHarvest(task, sim) {
    const p = this.person;
    const t = task.target;
    const world = this.world;
    const res = t.res;
    if (t.kind === 'tree') {
      // couper l'arbre : tronc + feuillage
      const h = t.height;
      for (let dy = 0; dy < h; dy++) world.setBlock(t.x, t.y + dy, t.z, B.AIR);
      for (let dx = -3; dx <= 3; dx++) {
        for (let dz = -3; dz <= 3; dz++) {
          for (let dy = -2; dy <= 1; dy++) {
            const lx = t.x + dx;
            const lz = t.z + dz;
            const ly = t.y + h + dy;
            if (world.getBlock(lx, ly, lz) === B.LEAVES) world.setBlock(lx, ly, lz, B.AIR);
          }
        }
      }
      world.trees = world.trees.filter((tr) => !(tr.x === t.x && tr.z === t.z));
      this._give(p, 'wood', 3 + Math.floor(p.stats.harvest * 0.8));
      // repousse : plantation possible
      if (Math.random() < 0.35) world.plants.push({ x: t.x, y: t.y + 1, z: t.z, stage: 0, kind: 'sapling' });
    } else if (t.kind === 'rock' || t.kind === 'ore') {
      world.setBlock(t.x, t.y, t.z, B.STONE);
      this._give(p, res, 2 + Math.floor(p.stats.harvest * 0.5));
    } else if (t.kind === 'plant') {
      world.setBlock(t.x, t.y, t.z, B.AIR);
      world.plants = world.plants.filter((pl) => !(pl.x === t.x && pl.z === t.z));
      this._give(p, res, 2);
    }
    if (p.carry >= 12) {
      this.assignTask({ type: 'carry' });
    } else {
      this.assignTask({ type: 'harvest', target: t });
    }
  }

  _harvestCrop(t, sim) {
    const p = this.person;
    this.world.setBlock(t.x, t.y + 1, t.z, B.AIR);
    const plot = sim.farmPlots.get(`${t.x},${t.z}`);
    if (plot) {
      plot.stage = 'empty';
      plot.stageT = 0;
    }
    this._give(p, 'food', 3 + Math.floor(Math.random() * 3));
  }

  _give(p, res, qty) {
    p.inventory[res] = (p.inventory[res] ?? 0) + qty;
    p.carry = Object.values(p.inventory).reduce((a, b) => a + b, 0);
  }

  // ---------- mouvement ----------
  _moveAlongPath(dt, sim) {
    const p = this.person;
    const ch = this.character;
    if (!p.path || p.path.length === 0) {
      this._moving = false;
      return;
    }
    // si la cible de la tâche est atteinte, on peut raccourcir
    let node = p.path[0];
    const speed = (p.stats.speed || 2.5) * (p.stats.energy < 15 ? 0.6 : 1) * (sim.weather === 'snow' ? 0.6 : sim.weather === 'storm' ? 0.7 : 1);
    const step = speed * dt * sim.timeScale;

    const tx = node[0] * 2 + 1;
    const tz = node[1] * 2 + 1;
    const dx = tx - p.x;
    const dz = tz - p.z;
    const d = Math.sqrt(dx * dx + dz * dz);
    if (d <= step) {
      p.x = tx;
      p.z = tz;
      p.path.shift();
      if (p.path.length === 0) this._moving = false;
    } else {
      p.x += (dx / d) * step;
      p.z += (dz / d) * step;
      this._moving = true;
    }

    // orientation vers le mouvement
    const ang = Math.atan2(dz, dx);
    ch.group.rotation.y = ang;
    ch.group.position.x = p.x;
    ch.group.position.z = p.z;
    ch.setPlacedY(this._groundY(p.x, p.z));
  }

  _groundY(x, z) {
    const h = this.world.getHeight(Math.floor(x), Math.floor(z));
    const surface = h > WATER_LEVEL ? h : WATER_LEVEL + 0.2;
    return surface;
  }

  // ---------- dialogue ----------
  _maybeDialogue(dt, sim) {
    const p = this.person;
    if (!p.alive) return;
    const now = sim.time;
    if (now - this._lastDialogueAt < 25 + Math.random() * 40) return;
    // dialogue lors des pauses ou des rencontres
    const idleOrRest = !p.task || p.task.type === 'rest' || p.task.type === 'eat';
    const partner = sim.nearestCharacter(p.x, p.z, 7, (o) => o.person.alive && o.person.clanId === p.clanId && o.person.id !== p.id);
    if (!idleOrRest || !partner) return;
    this._lastDialogueAt = now;
    const line = sim.generateDialogue(p, partner.person, sim);
    sim.log(`${p.name} : « ${line} »`, 'talk');
  }
}
