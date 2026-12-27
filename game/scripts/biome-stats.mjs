/* Outil de réglage : répartition des biomes sur une grande zone. */
await import("../world.js");
const W = globalThis.MCWorld;

const counts = {};
let minH = 999, maxH = -999;
const SPAN = 6000;
const STEP = 40;
for (let x = -SPAN; x <= SPAN; x += STEP) {
  for (let z = -SPAN; z <= SPAN; z += STEP) {
    const t = W.terrainAt(x, z, 4242);
    counts[t.biome.key] = (counts[t.biome.key] || 0) + 1;
    minH = Math.min(minH, t.height);
    maxH = Math.max(maxH, t.height);
  }
}
const total = Object.values(counts).reduce((a, b) => a + b, 0);
console.log("altitudes:", minH, "→", maxH);
for (const key of Object.keys(counts)) {
  console.log("  " + key.padEnd(10), counts[key], (counts[key] / total * 100).toFixed(1) + "%");
}
