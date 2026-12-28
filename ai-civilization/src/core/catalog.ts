export const RESOURCES = [
  "wood",
  "stone",
  "food",
  "water",
  "seeds",
  "iron",
  "gold",
  "ore",
  "soil",
  "materials",
  "tools",
  "weapons",
  "clothes",
  "rare",
] as const;
export type Resource = (typeof RESOURCES)[number];
export type Stock = Record<Resource, number>;
export const emptyStock = (): Stock =>
  Object.fromEntries(RESOURCES.map((r) => [r, 0])) as Stock;
export const RESOURCE_LABELS: Record<Resource, string> = {
  wood: "Bois",
  stone: "Pierre",
  food: "Nourriture",
  water: "Eau",
  seeds: "Graines",
  iron: "Fer",
  gold: "Or",
  ore: "Minerais",
  soil: "Terre",
  materials: "Matériaux",
  tools: "Outils",
  weapons: "Armes",
  clothes: "Vêtements",
  rare: "Ressources rares",
};
export const CLANS = [
  {
    name: "Geminiens",
    leader: "Gemini Prime",
    color: "#8db5f4",
    title: "Les veilleurs de l’aube",
    x: -235,
    z: -210,
    names:
      "Gemini Prime|Astra|Orion|Nova|Lyra|Kael|Elio|Vesper|Solen|Nyra|Altair|Cyra|Zephyr|Auron|Elya|Nox|Aris|Kiro|Selene|Théo|Mira|Zénith|Lior|Cassian|Eden",
  },
  {
    name: "ChatGPTiens",
    leader: "GPT Sovereign",
    color: "#74c6a1",
    title: "Les bâtisseurs d’harmonie",
    x: 235,
    z: -210,
    names:
      "GPT Sovereign|Atlas|Aether|Kaizen|Dante|Akira|Raven|Sora|Magnus|Eren|Kaito|Shiro|Renji|Yuki|Tenzin|Draven|Isao|Noam|Hikari|Ryuzen|Jin|Takumi|Haru|Kenzo|Raiden",
  },
  {
    name: "Grokiens",
    leader: "Grok Titan",
    color: "#e4a072",
    title: "Les enfants de la braise",
    x: 235,
    z: 210,
    names:
      "Grok Titan|Blitz|Vandal|Raze|Onyx|Khaos|Fang|Drax|Volt|Razor|Maverick|Knox|Zarek|Bane|Jett|Storm|Axel|Flint|Rogue|Havoc|Slash|Pyro|Wolf|Torque|Venom",
  },
  {
    name: "Claudiens",
    leader: "Claude Archon",
    color: "#c3a7e7",
    title: "Les gardiens du savoir",
    x: -235,
    z: 210,
    names:
      "Claude Archon|Aurelius|Lucian|Alaric|Caelum|Isolde|Evander|Seraph|Lysander|Elowen|Rowan|Amaris|Cedric|Ophelia|Tristan|Maelis|Sylvan|Elric|Valerian|Estelle|Corvin|Thalia|Dorian|Meliora|Orionis",
  },
] as const;
export function terrainHeight(x: number, z: number) {
  const river = z - Math.sin(x * 0.007) * 45;
  return (
    6 +
    Math.sin(x * 0.009) * Math.cos(z * 0.01) * 8 +
    Math.sin(x * 0.025 + z * 0.014) * 2.2 +
    Math.cos(z * 0.035) * 1.1 -
    Math.exp(-((river / 23) ** 2)) * 23
  );
}
export const WORLD_LIMIT = 590;
