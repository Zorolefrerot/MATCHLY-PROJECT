/// <reference lib="webworker" />
import {
  applyCommand,
  createWorld,
  parseWorld,
  STEP,
  step,
} from "./simulation";
import type { Command, World } from "./model";
let world: World | null = null,
  speed = 1,
  previous = performance.now(),
  accumulator = 0,
  lastPost = 0;
const post = () => {
  if (world) self.postMessage({ type: "state", world, speed });
};
self.onmessage = (event: MessageEvent) => {
  const m = event.data;
  try {
    if (m.type === "init") {
      world = m.world ? parseWorld(m.world) : createWorld();
      speed = m.world ? 0 : 1;
      accumulator = 0;
      previous = performance.now();
      post();
    } else if (!world) throw new Error("Le monde n’est pas initialisé.");
    else if (m.type === "speed") {
      if (![0, 1, 2, 5, 10].includes(m.speed))
        throw new Error("Vitesse invalide.");
      speed = m.speed;
      post();
    } else if (m.type === "command") {
      applyCommand(world, m.command as Command);
      post();
    } else if (m.type === "snapshot")
      self.postMessage({ type: "snapshot", world, request: m.request });
    else if (m.type === "load") {
      const candidate = parseWorld(m.world);
      world = candidate;
      speed = 0;
      accumulator = 0;
      post();
      self.postMessage({ type: "loaded" });
    } else if (m.type === "new") {
      world = createWorld(m.seed);
      speed = 1;
      accumulator = 0;
      post();
    }
  } catch (e) {
    self.postMessage({
      type: "error",
      message:
        e instanceof Error
          ? e.name === "ZodError"
            ? "Sauvegarde invalide : format, champs ou quantités incohérents."
            : e.message
          : "Erreur de simulation.",
    });
  }
};
setInterval(() => {
  const now = performance.now(),
    dt = Math.min(0.25, (now - previous) / 1000);
  previous = now;
  if (!world || !speed) return;
  accumulator += dt * speed;
  while (accumulator >= STEP) {
    step(world);
    accumulator -= STEP;
  }
  if (now - lastPost > 200) {
    post();
    lastPost = now;
  }
}, 50);
