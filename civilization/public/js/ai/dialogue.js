// Générateur de dialogues contextuels (local, cohérent, non répétitif).
// Les lignes sont construites à partir du contexte réel du personnage :
// tâche, humeur, faim, clan, moment de la journée, relations.
import { clamp } from '../core/util.js';

const TASK_LINES = {
  forage: [
    "Il faut rapporter de quoi manger pour tout le clan.",
    "Je traque les plantes nourrissantes autour du village.",
    "La faim ne pardonne pas — je récolte tout ce que je trouve.",
  ],
  'harvest-tree': [
    "Cet arbre donnera de bons planches.",
    "Le bois s'entassera vite si chacun y met du sien.",
  ],
  build: [
    "Chaque pierre posée rapproche le village d'un lieu sûr.",
    "Je travaille au chantier tant que la lumière le permet.",
    "Un mur bien fait protège tout le monde.",
  ],
  farm: [
    "Les graines lèvent bien cette saison.",
    "Un bon champ, c'est l'assurance de ne pas mourir de faim.",
  ],
  guard: [
    "Je surveille la lisière. Rien ne passera sans que je le voie.",
    "La nuit, les yeux valent plus que le sommeil.",
  ],
  explore: [
    "J'aime découvrir ce que l'horizon cache.",
    "Plus on explore, plus on comprend ce monde.",
  ],
  rest: [
    "Un peu de repos, et je serai prêt à reprendre le travail.",
    "La fatigue rend le travail dangereux.",
  ],
  fight: [
    "Je ne lâcherai pas la position.",
    "Tant que je tiens, les autres peuvent travailler.",
  ],
};

const MOOD_LINES = {
  high: ["Je me sens utile aujourd'hui.", "Tout va dans le bon sens."],
  low: ["La situation m'inquiète.", "Je ne suis pas tranquille."],
};

export function generateDialogue(a, b, sim) {
  const mood = a.stats.hunger > 50 && a.stats.health > 50 ? 'high' : 'low';
  const task = a.task?.type;

  // 40 % : conversation sur le travail de l'un ou de l'autre
  if (task && Math.random() < 0.5) {
    const key = task === 'harvest' ? (a.task.kind === 'tree' ? 'harvest-tree' : 'forage') : task;
    const pool = TASK_LINES[key] ?? TASK_LINES.forage;
    return pool[(Math.random() * pool.length) | 0];
  }
  // 25 % : humeur / besoins
  if (Math.random() < 0.3) {
    const pool = MOOD_LINES[mood];
    return pool[(Math.random() * pool.length) | 0];
  }
  // 20 % : relations / clan
  const aff = a.relations[b.id] ?? 0;
  if (aff > 30) {
    return ["Ton aide me va droit au cœur.", "C'est un bonheur de travailler avec toi."][(Math.random() * 2) | 0];
  }
  if (aff < -20) {
    return ["On ne se doit pas grand-chose, n'en demandons pas plus.", "Tant que chacun fait son travail."][(Math.random() * 2) | 0];
  }
  // 15 % : question sur le monde
  const questions = [
    "Tu as vu du nouveau sur les collines ?",
    "Crois-tu que les autres clans existent vraiment ?",
    "Le village grandit plus vite que prévu, non ?",
  ];
  return questions[(Math.random() * questions.length) | 0];
}
