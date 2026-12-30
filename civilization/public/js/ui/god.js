// ============================================================
//  GodPanel — interface du mode Dieu : contrôle total du monde.
//  Toutes les actions sont réelles dans la simulation et
//  enregistrées dans l'historique.
// ============================================================
import { B } from '../world/blocks.js';
import { BIOME, WATER_LEVEL, WORLD_SIZE } from '../world/world.js';
import { CLANS, CLAN_BY_ID } from '../clans/clans.js';
import { ANIMAL_DEFS, WEATHER_NAMES } from '../sim/sim.js';
import { clamp } from '../core/util.js';

const CATEGORIES = [
  ['climat', '🌤️ Climat'],
  ['time', '🕒 Temps'],
  ['terrain', '⛰️ Terrain'],
  ['eau', '💧 Eau'],
  ['vegetation', '🌲 Végétation'],
  ['animals', '🐾 Animaux'],
  ['resources', '📦 Ressources'],
  ['characters', '🧍 Personnages'],
  ['civilizations', '🏛️ Civilisations'],
  ['events', '✨ Événements'],
  ['teleport', '📍 Téléportation'],
];

export class GodPanel {
  constructor(sim, cameraRig) {
    this.sim = sim;
    this.rig = cameraRig;
    this.open = false;
    this.category = 'climat';
    this._build();
  }

  toggle() {
    this.open = !this.open;
    document.getElementById('god-panel').classList.toggle('show', this.open);
    if (this.open) this._render();
  }

  _build() {
    const root = document.getElementById('god-panel');
    root.innerHTML = `
      <div class="god-head">
        <b>🌐 MODE DIEU</b>
        <button id="god-close">✕</button>
      </div>
      <div class="god-tabs"></div>
      <div class="god-body"></div>
    `;
    document.getElementById('god-close').onclick = () => this.toggle();
    const tabs = root.querySelector('.god-tabs');
    tabs.innerHTML = CATEGORIES.map(([id, label]) => `<button class="god-tab" data-cat="${id}">${label}</button>`).join('');
    for (const tab of tabs.querySelectorAll('.god-tab')) {
      tab.onclick = () => {
        this.category = tab.dataset.cat;
        this._render();
      };
    }
    this.elBody = root.querySelector('.god-body');
  }

  _render() {
    const el = this.elBody;
    const sim = this.sim;
    const focus = this.rig.focus;
    const fx = Math.round(focus.x);
    const fz = Math.round(focus.z);

    switch (this.category) {
      case 'climat': {
        const opts = ['sunny', 'cloudy', 'rain', 'storm', 'thunder', 'fog', 'snow', 'heat', 'normal']
          .map((w) => `<button data-weather="${w}">${WEATHER_NAMES[w]}</button>`)
          .join('');
        el.innerHTML = `<div class="god-grid">${opts}</div><p class="god-hint">Les conditions météo ont des conséquences réelles (eau, cultures, bâtiments, déplacements).</p>`;
        for (const b of el.querySelectorAll('[data-weather]')) {
          b.onclick = () => {
            sim.setWeather(b.dataset.weather);
            sim.log(`Le dieu impose : ${WEATHER_NAMES[b.dataset.weather]}.`, 'god');
          };
        }
        break;
      }
      case 'time': {
        el.innerHTML = `
          <div class="god-grid">
            <button data-day="0">🌅 Aube</button>
            <button data-day="0.25">☀️ Midi</button>
            <button data-day="0.5">🌇 Coucher</button>
            <button data-day="0.75">🌙 Minuit</button>
          </div>
          <h4>Vitesse</h4>
          <div class="god-grid">
            <button data-speed="0">⏸️ Pause</button>
            <button data-speed="1">▶️ 1x</button>
            <button data-speed="2">⏩ 2x</button>
            <button data-speed="4">⏭️ 4x</button>
          </div>
          <h4>Heure précise</h4>
          <div class="god-row"><input id="god-hour" type="number" min="0" max="239" value="60"><button id="god-set-hour">Appliquer</button></div>
        `;
        for (const b of el.querySelectorAll('[data-day]')) b.onclick = () => sim.setDayTime(Number(b.dataset.day));
        for (const b of el.querySelectorAll('[data-speed]')) b.onclick = () => sim.setTimeScale(Number(b.dataset.speed));
        document.getElementById('god-set-hour').onclick = () => {
          sim.setDayTime((Number(document.getElementById('god-hour').value) || 0) / 240);
        };
        break;
      }
      case 'terrain': {
        el.innerHTML = `
          <div class="god-grid">
            <button data-edit="raise">⬆️ Élever</button>
            <button data-edit="lower">⬇️ Abaisser</button>
            <button data-edit="dig">🕳️ Creuser</button>
            <button data-edit="fill">🧱 Remplir</button>
          </div>
          <h4>Rayon</h4>
          <div class="god-row"><input id="god-radius" type="range" min="1" max="8" value="3"><span id="god-radius-v">3</span></div>
          <h4>Modifier le relief</h4>
          <div class="god-grid">
            <button data-relief="mountain">⛰️ Montagne</button>
            <button data-relief="valley">🏞️ Vallée</button>
            <button data-relief="passage">🛤️ Passage</button>
          </div>
          <p class="god-hint">Appliqué autour de la caméra (${fx}, ${fz}).</p>
        `;
        const radiusEl = document.getElementById('god-radius');
        radiusEl.oninput = () => (document.getElementById('god-radius-v').textContent = radiusEl.value);
        for (const b of el.querySelectorAll('[data-edit]')) {
          b.onclick = () => this._editTerrain(b.dataset.edit, Number(radiusEl.value));
        }
        for (const b of el.querySelectorAll('[data-relief]')) {
          b.onclick = () => this._editRelief(b.dataset.relief);
        }
        break;
      }
      case 'eau': {
        el.innerHTML = `
          <div class="god-grid">
            <button data-water="lake">💧 Lac</button>
            <button data-water="pond">🪣 Étang</button>
            <button data-water="river">🌊 Rivière</button>
            <button data-water="ocean">🏖️ Océan</button>
            <button data-water="source">⛲ Source</button>
          </div>
          <p class="god-hint">Appliqué à la position de la caméra. Les personnages pourront s'y désaltérer.</p>
        `;
        for (const b of el.querySelectorAll('[data-water]')) {
          b.onclick = () => this._createWater(b.dataset.water);
        }
        break;
      }
      case 'vegetation': {
        el.innerHTML = `
          <div class="god-grid">
            <button data-veg="tree">🌳 Arbre</button>
            <button data-veg="forest">🌲 Forêt</button>
            <button data-veg="plant">🌿 Plante</button>
            <button data-veg="flower">🌸 Fleur</button>
            <button data-veg="rock">🪨 Rocher</button>
            <button data-veg="ore">💎 Minerai</button>
            <button data-veg="fertile">🌱 Terre fertile</button>
            <button data-veg="mountain2">⛰️ Montagne</button>
          </div>
          <h4>Rayon (forêt)</h4>
          <div class="god-row"><input id="god-veg-r" type="range" min="2" max="14" value="6"><span id="god-veg-rv">6</span></div>
          <p class="god-hint">Les éléments créés sont réels : les personnages récoltent, construisent et utilisent le monde.</p>
        `;
        const r = document.getElementById('god-veg-r');
        r.oninput = () => (document.getElementById('god-veg-rv').textContent = r.value);
        for (const b of el.querySelectorAll('[data-veg]')) {
          b.onclick = () => this._createVegetation(b.dataset.veg, Number(r.value));
        }
        break;
      }
      case 'animals': {
        const opts = Object.keys(ANIMAL_DEFS)
          .map((s) => `<button data-animal="${s}">${s}</button>`)
          .join('');
        el.innerHTML = `
          <div class="god-grid">${opts}</div>
          <h4>Quantité</h4>
          <div class="god-row"><input id="god-animal-n" type="number" min="1" max="30" value="3"><button id="god-animal-spawn">Créer</button></div>
          <p class="god-hint">Les animaux sont autonomes : ils se déplacent, se nourrissent, se reproduisent. Les prédateurs attaquent.</p>
        `;
        for (const b of el.querySelectorAll('[data-animal]')) {
          b.onclick = () => {
            document.getElementById('god-animal-n').value = 3;
            const n = Number(document.getElementById('god-animal-n').value) || 1;
            sim.spawnAnimal(b.dataset.animal, fx, fz, n);
          };
        }
        document.getElementById('god-animal-spawn').onclick = () => {
          const sel = el.querySelector('[data-animal]:hover');
          const n = Number(document.getElementById('god-animal-n').value) || 1;
          sim.spawnAnimal('cow', fx, fz, n);
        };
        break;
      }
      case 'resources': {
        const res = ['wood', 'stone', 'iron', 'gold', 'food', 'water', 'seeds', 'coal', 'sand'];
        const clanSelect = `<select id="god-res-clan">${CLANS.map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}</select>`;
        el.innerHTML = `
          <div class="god-row">${clanSelect}</div>
          <div class="god-grid">
            ${res.map((r) => `<button data-res="${r}">+${r}</button>`).join('')}
          </div>
          <h4>Quantité</h4>
          <div class="god-row"><input id="god-res-n" type="number" min="1" max="500" value="50"></div>
        `;
        for (const b of el.querySelectorAll('[data-res]')) {
          b.onclick = () => {
            const cid = document.getElementById('god-res-clan').value;
            const n = Number(document.getElementById('god-res-n').value) || 10;
            sim.giveResources(cid, { [b.dataset.res]: n });
            sim.history.add('divine', { clan: sim.clanName(cid), detail: `Le dieu dépose ${n} ${b.dataset.res} aux ${sim.clanName(cid)}.` });
          };
        }
        break;
      }
      case 'characters': {
        const people = sim.people
          .map((p) => `<option value="${p.id}">${p.name} (${sim.clanName(p.clanId)})${p.alive ? '' : ' · mort'}</option>`)
          .join('');
        el.innerHTML = `
          <div class="god-row"><select id="god-char">${people}</select></div>
          <div class="god-grid">
            <button data-char-act="follow">👁️ Suivre</button>
            <button data-char-act="teleport">📍 Téléporter</button>
            <button data-char-act="heal">💚 Soigner</button>
            <button data-char-act="invincible">🛡️ Invincible</button>
            <button data-char-act="resurrect">✨ Résurrection</button>
            <button data-char-act="boost">💪 Compétence +</button>
          </div>
          <p class="god-hint">Téléportation vers la position de la caméra.</p>
        `;
        for (const b of el.querySelectorAll('[data-char-act]')) {
          b.onclick = () => {
            const id = document.getElementById('god-char').value;
            const p = sim.people.find((m) => m.id === id);
            if (!p) return;
            const act = b.dataset.charAct;
            if (act === 'follow') {
              const brain = sim.brains.get(id);
              if (brain) sim.rig.follow(brain);
            } else if (act === 'teleport') {
              sim.teleportCharacter(id, fx, fz);
            } else if (act === 'heal') {
              sim.healCharacter(id);
            } else if (act === 'invincible') {
              p.invincible = !p.invincible;
            } else if (act === 'resurrect') {
              sim.resurrect(id);
            } else if (act === 'boost') {
              p.stats.construction = clamp(p.stats.construction + 0.5, 1, 10);
              p.stats.harvest = clamp(p.stats.harvest + 0.5, 1, 10);
              p.stats.combat = clamp(p.stats.combat + 0.5, 1, 10);
            }
            sim.log(`Intervention divine sur ${p.name} (${act}).`, 'god');
          };
        }
        break;
      }
      case 'civilizations': {
        const clanSelect = `<select id="god-civ-clan">${CLANS.map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}</select>`;
        el.innerHTML = `
          <div class="god-row">${clanSelect}</div>
          <h4>Cible</h4>
          <div class="god-row"><select id="god-civ-target">${CLANS.map((c) => `<option value="${c.id}">${c.name}</option>`).join('')}</select></div>
          <div class="god-grid">
            <button data-civ="war">⚔️ Déclarer la guerre</button>
            <button data-civ="peace">🕊️ Réconcilier</button>
            <button data-civ="gift">🎁 Donner des ressources</button>
            <button data-civ="boost">📈 Progrès +1</button>
          </div>
        `;
        for (const b of el.querySelectorAll('[data-civ]')) {
          b.onclick = () => {
            const cid = document.getElementById('god-civ-clan').value;
            const tid = document.getElementById('god-civ-target').value;
            if (b.dataset.civ === 'war') sim.declareWar(cid, tid);
            if (b.dataset.civ === 'peace') sim.makePeace(cid, tid);
            if (b.dataset.civ === 'gift') {
              sim.giveResources(cid, { wood: 100, stone: 100, food: 100 });
              sim.history.add('divine', { clan: sim.clanName(cid), detail: 'Le dieu offre des ressources.' });
            }
            if (b.dataset.civ === 'boost') {
              const st = sim.clanState(cid);
              st.techPoints = Math.max(st.techPoints, [0, 40, 120, 260, 480, 800][st.level] ?? 0);
            }
          };
        }
        break;
      }
      case 'events': {
        el.innerHTML = `
          <div class="god-grid">
            <button data-event="migration">🦌 Migration</button>
            <button data-event="discovery">💎 Découverte</button>
            <button data-event="disaster">🌪️ Catastrophe</button>
            <button data-event="drought">🥵 Sécheresse</button>
            <button data-event="invasion">🐺 Invasion</button>
            <button data-event="mystery">❓ Événement</button>
            <button data-event="fertile">🌱 Zone fertile</button>
          </div>
          <p class="god-hint">Les événements ont des conséquences réelles sur la simulation.</p>
        `;
        for (const b of el.querySelectorAll('[data-event]')) {
          b.onclick = () => this._triggerEvent(b.dataset.event, fx, fz);
        }
        break;
      }
      case 'teleport': {
        el.innerHTML = `
          <div class="god-row">
            <input id="god-tp-x" type="number" min="0" max="${WORLD_SIZE}" placeholder="X">
            <input id="god-tp-z" type="number" min="0" max="${WORLD_SIZE}" placeholder="Z">
            <button id="god-tp-go">Téléporter</button>
          </div>
          <div class="god-grid">
            <button id="god-tp-center">Centre du monde</button>
            <button id="god-tp-village">Village aléatoire</button>
          </div>
        `;
        const go = () => {
          const x = Number(document.getElementById('god-tp-x').value);
          const z = Number(document.getElementById('god-tp-z').value);
          if (Number.isFinite(x) && Number.isFinite(z)) this.rig.teleport(x, z, 30);
        };
        document.getElementById('god-tp-go').onclick = go;
        document.getElementById('god-tp-center').onclick = () => this.rig.teleport(WORLD_SIZE / 2, WORLD_SIZE / 2, 40);
        document.getElementById('god-tp-village').onclick = () => {
          const v = sim.clans.values().next().value.village;
          this.rig.teleport(v.x, v.z, 30);
        };
        break;
      }
    }
  }

  // ---------- actions réelles ----------
  _editTerrain(mode, r) {
    const sim = this.sim;
    const world = sim.world;
    const fx = Math.round(this.rig.focus.x);
    const fz = Math.round(this.rig.focus.z);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (Math.abs(dx) + Math.abs(dz) > r) continue;
        const x = fx + dx;
        const z = fz + dz;
        if (x < 1 || z < 1 || x >= WORLD_SIZE - 1 || z >= WORLD_SIZE - 1) continue;
        const h = world.getHeight(x, z);
        if (mode === 'raise') {
          const surface = world.getBiome(x, z) === BIOME.DESERT ? B.SAND : B.GRASS;
          world.setBlock(x, h + 1, z, B.DIRT);
          world.setBlock(x, h + 2, z, surface);
        } else if (mode === 'lower') {
          if (h > 3) world.setBlock(x, h, z, B.AIR);
        } else if (mode === 'dig') {
          for (let dy = 1; dy <= 4; dy++) {
            const t = world.getBlock(x, h - dy + 1, z);
            if (t !== B.AIR) world.setBlock(x, h - dy + 1, z, B.AIR);
          }
        } else if (mode === 'fill') {
          for (let dy = h - 1; dy >= Math.max(0, h - 4); dy--) {
            if (world.getBlock(x, dy, z) === B.AIR) world.setBlock(x, dy, z, B.DIRT);
          }
        }
      }
    }
    sim.log(`Modification du terrain (${mode}, rayon ${r}).`, 'god');
  }

  _editRelief(kind) {
    const sim = this.sim;
    const world = sim.world;
    const fx = Math.round(this.rig.focus.x);
    const fz = Math.round(this.rig.focus.z);
    for (let dx = -8; dx <= 8; dx++) {
      for (let dz = -8; dz <= 8; dz++) {
        const d = Math.sqrt(dx * dx + dz * dz);
        if (d > 8) continue;
        const x = fx + dx;
        const z = fz + dz;
        if (x < 2 || z < 2 || x >= WORLD_SIZE - 2 || z >= WORLD_SIZE - 2) continue;
        const h = world.getHeight(x, z);
        if (kind === 'mountain') {
          const peak = Math.max(0, 8 - d);
          for (let dy = 0; dy < peak; dy++) {
            const surface = world.getBiome(x, z) === BIOME.SNOW ? B.SNOW : B.STONE;
            world.setBlock(x, h + dy, z, dy === peak - 1 ? surface : B.STONE);
          }
        } else if (kind === 'valley') {
          for (let dy = 0; dy < 4 && h - dy > 2; dy++) world.setBlock(x, h - dy, z, B.AIR);
        } else if (kind === 'passage') {
          for (let dy = 0; dy < 3; dy++) {
            if (Math.abs(dz) <= 1) world.setBlock(x, h - dy, z, B.AIR);
          }
        }
      }
    }
    sim.log(`Relief modifié : ${kind}.`, 'god');
  }

  _createWater(kind) {
    const sim = this.sim;
    const world = sim.world;
    const fx = Math.round(this.rig.focus.x);
    const fz = Math.round(this.rig.focus.z);
    const r = kind === 'ocean' ? 18 : kind === 'lake' ? 8 : kind === 'pond' ? 4 : kind === 'river' ? 3 : 2;
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        if (kind === 'river' && Math.abs(dz) > 1 && Math.abs(dx) > r) continue;
        if (Math.abs(dx) + Math.abs(dz) > r) continue;
        const x = fx + dx;
        const z = fz + dz;
        if (x < 1 || z < 1 || x >= WORLD_SIZE - 1 || z >= WORLD_SIZE - 1) continue;
        const h = world.getHeight(x, z);
        for (let dy = h; dy <= WATER_LEVEL; dy++) world.setBlock(x, dy, z, B.WATER);
        if (h > WATER_LEVEL) {
          // rive en sable
          world.setBlock(x, h, z, B.SAND);
        }
      }
    }
    sim.log(`Eau créée : ${kind} (${fx}, ${fz}).`, 'god');
  }

  _createVegetation(kind, r) {
    const sim = this.sim;
    const world = sim.world;
    const fx = Math.round(this.rig.focus.x);
    const fz = Math.round(this.rig.focus.z);
    const count = kind === 'tree' ? 1 : kind === 'forest' ? Math.min(40, r * r) : 1;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = kind === 'tree' ? 0 : Math.sqrt(Math.random()) * r * 2;
      const x = clamp(Math.round(fx + Math.cos(ang) * rad), 2, WORLD_SIZE - 3);
      const z = clamp(Math.round(fz + Math.sin(ang) * rad), 2, WORLD_SIZE - 3);
      const h = world.getHeight(x, z);
      if (h <= WATER_LEVEL) continue;
      const surface = world.getBlock(x, h, z);
      if (surface !== B.GRASS && surface !== B.DIRT) continue;
      if (kind === 'tree' || kind === 'forest') {
        world.placeTree(x, h, z, 4 + Math.floor(Math.random() * 3), Math.random);
      } else if (kind === 'plant' || kind === 'flower') {
        world.setBlock(x, h + 1, z, B.CROP);
        world.plants.push({ x, y: h + 1, z, stage: 2, kind: 'wild' });
      } else if (kind === 'rock') {
        world.setBlock(x, h + 1, z, B.STONE);
      } else if (kind === 'ore') {
        const ores = [B.COAL, B.IRON, B.GOLD];
        world.setBlock(x, h - 2, z, ores[Math.floor(Math.random() * ores.length)]);
      } else if (kind === 'fertile') {
        world.setBlock(x, h, z, B.GRASS);
        world.setBlock(x, h + 1, z, B.CROP);
        world.plants.push({ x, y: h + 1, z, stage: 2, kind: 'wild' });
      } else if (kind === 'mountain2') {
        for (let dy = 0; dy < 6; dy++) world.setBlock(x, h + dy, z, B.STONE);
      }
    }
    sim.log(`${kind} créé autour de (${fx}, ${fz}).`, 'god');
  }

  _triggerEvent(kind, fx, fz) {
    const sim = this.sim;
    const clan = sim.clans.values().next().value;
    if (kind === 'migration') {
      sim.spawnAnimal('deer', fx, fz, 8);
      sim.history.add('event', { detail: "Une migration d'animaux traverse le monde." });
    } else if (kind === 'discovery') {
      sim.spawnAnimal('rabbit', fx, fz, 4);
      for (let i = 0; i < 6; i++) {
        const x = clamp(fx + (Math.random() - 0.5) * 10, 2, WORLD_SIZE - 3);
        const z = clamp(fz + (Math.random() - 0.5) * 10, 2, WORLD_SIZE - 3);
        sim.world.setBlock(Math.round(x), sim.world.getHeight(Math.round(x), Math.round(z)) - 2, Math.round(z), Math.random() < 0.5 ? B.IRON : B.GOLD);
      }
      sim.history.add('event', { detail: 'Une nouvelle zone riche en ressources est découverte.' });
    } else if (kind === 'disaster') {
      sim.setWeather('storm');
      sim.log('Le dieu déclenche une catastrophe naturelle.', 'god');
    } else if (kind === 'drought') {
      sim.setWeather('heat');
      sim.history.add('event', { detail: 'Une sécheresse frappe le monde.' });
    } else if (kind === 'invasion') {
      sim.spawnAnimal('wolf', fx, fz, 6);
      sim.spawnAnimal('bear', fx, fz, 2);
      sim.history.add('event', { detail: "Une invasion d'animaux sauvages menace la région." });
    } else if (kind === 'mystery') {
      sim.spawnAnimal('bird', fx, fz, 5);
      sim.history.add('event', { detail: 'Un événement mystérieux se produit dans le monde.' });
    } else if (kind === 'fertile') {
      this._createVegetation('fertile', 4);
      sim.history.add('event', { detail: 'Une nouvelle zone fertile apparaît.' });
    }
    sim.log(`Événement déclenché : ${kind}.`, 'god');
  }
}
