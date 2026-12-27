// ============================================================
//  Les quatre civilisations — identités, 100 noms, traits.
//  Chaque clan : 25 membres dont le chef (index 0).
// ============================================================
import { makeRng } from '../core/util.js';

export const CLANS = [
  {
    id: 'gemini',
    name: 'Geminiens',
    leaderName: 'Gemini Prime',
    leaderTitle: 'Guide stellaire',
    color: 0x3b82f6,
    accent: 0x93c5fd,
    colors: ['#3b82f6', '#60a5fa', '#1d4ed8'],
    philosophy: 'Exploration, connaissance et équilibre.',
    traits: { courage: 0.6, prudence: 0.55, ambition: 0.65, diligence: 0.6, sociabilite: 0.7 },
    skillBias: { harvest: 0.5, construction: 0.5, combat: 0.5, exploration: 0.85 },
    image: 'assets/characters/gemini-clan.png',
    names: [
      'Gemini Prime', 'Astra', 'Orion', 'Nova', 'Lyra', 'Kael', 'Elio', 'Vesper', 'Solen', 'Nyra',
      'Altair', 'Cyra', 'Zephyr', 'Auron', 'Elya', 'Nox', 'Aris', 'Kiro', 'Selene', 'Théo',
      'Mira', 'Zénith', 'Lior', 'Cassian', 'Eden',
    ],
  },
  {
    id: 'gpt',
    name: 'ChatGPTiens',
    leaderName: 'GPT Sovereign',
    leaderTitle: 'Organisateur suprême',
    color: 0x059669,
    accent: 0x6ee7b7,
    colors: ['#059669', '#10b981', '#065f46'],
    philosophy: 'Organisation, efficacité et coopération systématique.',
    traits: { courage: 0.55, prudence: 0.7, ambition: 0.7, diligence: 0.85, sociabilite: 0.7 },
    skillBias: { harvest: 0.65, construction: 0.8, combat: 0.45, exploration: 0.55 },
    image: 'assets/characters/gpt-clan.png',
    names: [
      'GPT Sovereign', 'Atlas', 'Aether', 'Kaizen', 'Dante', 'Akira', 'Raven', 'Sora', 'Magnus', 'Eren',
      'Kaito', 'Shiro', 'Renji', 'Yuki', 'Tenzin', 'Draven', 'Isao', 'Noam', 'Hikari', 'Ryuzen',
      'Jin', 'Takumi', 'Haru', 'Kenzo', 'Raiden',
    ],
  },
  {
    id: 'grok',
    name: 'Grokiens',
    leaderName: 'Grok Titan',
    leaderTitle: 'Gardien des frontières',
    color: 0xdc2626,
    accent: 0xfca5a5,
    colors: ['#dc2626', '#ef4444', '#7f1d1d'],
    philosophy: 'Force, audace et défense du territoire.',
    traits: { courage: 0.9, prudence: 0.35, ambition: 0.6, diligence: 0.55, sociabilite: 0.45 },
    skillBias: { harvest: 0.45, construction: 0.55, combat: 0.95, exploration: 0.5 },
    image: 'assets/characters/grok-clan.png',
    names: [
      'Grok Titan', 'Blitz', 'Vandal', 'Raze', 'Onyx', 'Khaos', 'Fang', 'Drax', 'Volt', 'Razor',
      'Maverick', 'Knox', 'Zarek', 'Bane', 'Jett', 'Storm', 'Axel', 'Flint', 'Rogue', 'Havoc',
      'Slash', 'Pyro', 'Wolf', 'Torque', 'Venom',
    ],
  },
  {
    id: 'claude',
    name: 'Claudiens',
    leaderName: 'Claude Archon',
    leaderTitle: 'Architecte de la pensée',
    color: 0x8b5cf6,
    accent: 0xc4b5fd,
    colors: ['#8b5cf6', '#a78bfa', '#5b21b6'],
    philosophy: 'Réflexion, art, diplomatie et construction durable.',
    traits: { courage: 0.55, prudence: 0.75, ambition: 0.6, diligence: 0.75, sociabilite: 0.8 },
    skillBias: { harvest: 0.5, construction: 0.75, combat: 0.5, exploration: 0.6 },
    image: 'assets/characters/claude-clan.png',
    names: [
      'Claude Archon', 'Aurelius', 'Lucian', 'Alaric', 'Caelum', 'Isolde', 'Evander', 'Seraph',
      'Lysander', 'Elowen', 'Rowan', 'Amaris', 'Cedric', 'Ophelia', 'Tristan', 'Maelis', 'Sylvan',
      'Elric', 'Valerian', 'Estelle', 'Corvin', 'Thalia', 'Dorian', 'Meliora', 'Orionis',
    ],
  },
];

export const CLAN_BY_ID = Object.fromEntries(CLANS.map((c) => [c.id, c]));

// Génère les données de tous les personnages (100) à partir des clans.
export function createPopulation(seed = 20261227) {
  const rng = makeRng(seed ^ 0x51ed2701);
  const people = [];
  for (const clan of CLANS) {
    clan.members = [];
    clan.startPos = null; // rempli par le monde (spawn)
    for (let i = 0; i < clan.names.length; i++) {
      const name = clan.names[i];
      const isChief = i === 0;
      const r1 = rng();
      const r2 = rng();
      const r3 = rng();
      const r4 = rng();
      const r5 = rng();
      const traits = {
        courage: clamp01(clan.traits.courage + (r1 - 0.5) * 0.5),
        prudence: clamp01(clan.traits.prudence + (r2 - 0.5) * 0.5),
        ambition: clamp01(clan.traits.ambition + (r3 - 0.5) * 0.5),
        diligence: clamp01(clan.traits.diligence + (r4 - 0.5) * 0.5),
        sociabilite: clamp01(clan.traits.sociabilite + (r5 - 0.5) * 0.5),
      };
      // Compétence principale selon la personnalité + biais du clan
      const skills = {
        harvest: round1(clan.skillBias.harvest + (r1 - 0.5) * 0.6),
        construction: round1(clan.skillBias.construction + (r2 - 0.5) * 0.6),
        combat: round1(clan.skillBias.combat + (r3 - 0.5) * 0.6),
        exploration: round1(clan.skillBias.exploration + (r4 - 0.5) * 0.6),
      };
      // Le plus fort en construction devient bâtisseur naturel, etc.
      const primary = Object.entries(skills).sort((a, b) => b[1] - a[1])[0][0];
      skills[primary] = round1(Math.min(9.5, skills[primary] + 0.8));
      if (isChief) {
        skills.intelligence = 9.2;
        skills.construction = round1(Math.min(9.8, skills.construction + 1));
      }
      const person = {
        id: `${clan.id}-${i}`,
        name,
        clanId: clan.id,
        isChief,
        role: isChief ? 'chief' : primaryRole(primary),
        traits,
        stats: {
          health: isChief ? 100 : 70 + Math.round(r5 * 35),
          hunger: 70 + Math.round(r1 * 30),
          water: 70 + Math.round(r2 * 30),
          energy: 80 + Math.round(r3 * 20),
          strength: round1(4 + r4 * 4 + (isChief ? 1.5 : 0)),
          intelligence: round1(4 + r1 * 4 + (isChief ? 5 : 0)),
          construction: skills.construction,
          harvest: skills.harvest,
          combat: skills.combat,
          speed: round1(2.2 + r2 * 1.6),
          experience: 0,
        },
        inventory: {},
        emotional: { mood: 0.6, fear: 0, energy: 0.8 },
        relations: {}, // {characterId: affinity -100..100}
        loyalty: 70 + Math.round(r3 * 30),
        primarySkill: primary,
        state: 'idle',
        task: null,
        path: null,
        target: null,
        carry: 0,
        carried: {},
        invincible: false,
        alive: true,
        home: null, // building id
        sleepSpot: null,
        variant: {
          height: 0.85 + r4 * 0.35,
          hueShift: (r5 - 0.5) * 0.12,
          accessory: r1 > 0.75 ? 'cape' : r2 > 0.8 ? 'hood' : null,
        },
        born: 0,
        lastDialogue: 0,
      };
      clan.members.push(person);
      people.push(person);
    }
  }
  return people;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}
function round1(v) {
  return Math.round(v * 10) / 10;
}
function primaryRole(skill) {
  return { harvest: 'forager', construction: 'bâtisseur', combat: 'guerrier', exploration: 'explorateur' }[skill] || 'travailleur';
}
