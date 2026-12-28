import { inventory, totals } from "./economy";
export { inventory, totals } from "./economy";
import {
  CLANS,
  RESOURCES,
  emptyStock,
  type Resource,
  type Stock,
  WORLD_LIMIT,
} from "./catalog";
import {
  WorldSchema,
  type World,
  type Person,
  type Inventory,
  type Command,
  type Totals,
  type Building,
} from "./model";

export const STEP = 0.25;
export function random(w: World) {
  w.rng = (w.rng * 1664525 + 1013904223) % 1_000_000_000;
  return w.rng / 1_000_000_000;
}
export function emit(
  w: World,
  kind: World["events"][number]["kind"],
  text: string,
  clan: number | null = null,
) {
  w.events.push({ id: ++w.sequence, time: w.time, kind, text, clan });
  if (w.events.length > 400) w.events.shift();
}
function transaction(
  w: World,
  kind: World["transactions"][number]["kind"],
  from: string | null,
  to: string | null,
  r: Resource,
  q: number,
) {
  w.transactions.push({
    id: ++w.sequence,
    time: w.time,
    kind,
    from,
    to,
    resource: r,
    quantity: q,
  });
  if (w.transactions.length > 2000) w.transactions.shift();
}
function validQuantity(q: number) {
  if (!Number.isSafeInteger(q) || q <= 0 || q > 1_000_000)
    throw new Error("Quantité entière attendue entre 1 et 1 000 000.");
}
export function transfer(
  w: World,
  from: string,
  to: string,
  r: Resource,
  q: number,
  useReservation = false,
) {
  validQuantity(q);
  if (from === to) throw new Error("Les emplacements doivent être différents.");
  const a = inventory(w, from),
    b = inventory(w, to);
  const available = useReservation ? a.reserved[r] : a.stock[r] - a.reserved[r];
  if (q > available) throw new Error("Stock disponible insuffisant.");
  if (b.stock[r] + q > 1_000_000_000)
    throw new Error("Capacité comptable dépassée.");
  a.stock[r] -= q;
  b.stock[r] += q;
  if (useReservation) a.reserved[r] -= q;
  transaction(w, "transfer", from, to, r, q);
}
function consume(w: World, id: string, r: Resource, q: number) {
  const i = inventory(w, id);
  if (i.stock[r] - i.reserved[r] < q) return false;
  i.stock[r] -= q;
  w.clans[i.clan].flows.consumed[r] += q;
  transaction(w, "consume", id, null, r, q);
  return true;
}
export function createWorld(seed = 74821): World {
  if (!Number.isInteger(seed) || seed < 0 || seed > 999_999_999)
    throw new Error("Graine invalide.");
  const w: World = {
    format: "genesis-world",
    version: 1,
    seed,
    rng: seed,
    time: 0,
    hour: 8,
    dayLength: 1200,
    weather: "clear",
    people: [],
    clans: [],
    inventories: [],
    nodes: [],
    buildings: [],
    events: [],
    transactions: [],
    samples: [],
    sequence: 0,
  };
  for (let c = 0; c < 4; c++) {
    const clan = CLANS[c];
    w.clans.push({
      id: c,
      goal: "Rassembler les premières ressources et bâtir des abris.",
      decisionAt: 0,
      built: 0,
      flows: {
        harvested: emptyStock(),
        produced: emptyStock(),
        consumed: emptyStock(),
        lost: emptyStock(),
        divine: emptyStock(),
      },
    });
    const stock = {
      ...emptyStock(),
      food: 95,
      water: 95,
      wood: 18,
      stone: 8,
      seeds: 12,
    };
    w.inventories.push({
      id: `depot-${c}`,
      clan: c,
      label: "Réserve centrale",
      stock,
      reserved: emptyStock(),
    });
    clan.names.split("|").forEach((name, j) => {
      const id = `p-${c}-${j}`,
        a = random(w) * Math.PI * 2,
        d = 5 + random(w) * 16;
      w.people.push({
        id,
        name,
        clan: c,
        leader: j === 0,
        x: clan.x + Math.cos(a) * d,
        z: clan.z + Math.sin(a) * d,
        health: 100,
        hunger: random(w) * 22,
        thirst: random(w) * 22,
        energy: 75 + random(w) * 25,
        strength: 30 + random(w) * 60,
        intelligence: 30 + random(w) * 60,
        building: 30 + random(w) * 60,
        harvesting: 30 + random(w) * 60,
        combat: 30 + random(w) * 60,
        speed: 7 + random(w) * 3,
        experience: 0,
        loyalty: 90,
        personality: (
          ["prudent", "audacieux", "sociable", "méthodique"] as const
        )[j % 4],
        emotion: "Confiant",
        role:
          j < 6
            ? "wood"
            : j < 11
              ? "stone"
              : j < 18
                ? "food"
                : j < 22
                  ? "water"
                  : "builder",
        assignment:
          j < 6
            ? "wood"
            : j < 11
              ? "stone"
              : j < 18
                ? "food"
                : j < 22
                  ? "water"
                  : "builder",
        phase: "seek",
        target: null,
        work: 0,
        alive: true,
        history: ["Fondation de la civilisation."],
      });
      w.inventories.push({
        id,
        clan: c,
        label: name,
        stock: emptyStock(),
        reserved: emptyStock(),
      });
    });
    for (let j = 0; j < 115; j++) {
      const a = random(w) * Math.PI * 2,
        d = 38 + random(w) * 105;
      const kind =
        j < 60 ? "wood" : j < 82 ? "stone" : j < 108 ? "food" : "water";
      const cap =
        kind === "wood"
          ? 50
          : kind === "stone"
            ? 100
            : kind === "food"
              ? 45
              : 100000;
      w.nodes.push({
        id: `node-${c}-${j}`,
        kind,
        x: clan.x + Math.cos(a) * d,
        z: clan.z + Math.sin(a) * d,
        quantity: cap,
        capacity: cap,
      });
    }
    emit(
      w,
      "founding",
      `${clan.leader} fonde la civilisation des ${clan.name} avec 25 membres.`,
      c,
    );
  }
  for (let j = 0; j < 650; j++) {
    const x = (random(w) - 0.5) * 1120,
      z = (random(w) - 0.5) * 1120;
    if (
      Math.abs(z - Math.sin(x * 0.007) * 45) < 38 ||
      CLANS.some((c) => Math.hypot(c.x - x, c.z - z) < 150)
    )
      continue;
    w.nodes.push({
      id: `wild-${j}`,
      kind: j % 6 === 0 ? "stone" : "wood",
      x,
      z,
      quantity: 80,
      capacity: 80,
    });
  }
  sample(w);
  return w;
}
function sample(w: World) {
  w.samples.push({
    time: w.time,
    clans: w.clans.map((c) => totals(w, c.id).total),
  });
  if (w.samples.length > 180) w.samples.shift();
}
function remember(p: Person, text: string) {
  p.history.push(text);
  if (p.history.length > 30) p.history.shift();
}
function decide(w: World, c: number) {
  const clan = w.clans[c],
    members = w.people.filter((p) => p.clan === c && p.alive),
    t = totals(w, c).total;
  const urgent = t.food < 60 ? "food" : t.water < 60 ? "water" : null;
  const goal =
    urgent === "food"
      ? "Priorité nourriture : renforcer les équipes de cueillette."
      : urgent === "water"
        ? "Priorité eau : réapprovisionner les réserves."
        : "Récolter, transporter les matériaux et construire des abris.";
  if (goal !== clan.goal) {
    clan.goal = goal;
    emit(w, "decision", `${CLANS[c].leader} : ${goal}`, c);
  }
  // Queue the next assignment without interrupting a delivery or duplicating its goods.
  members.forEach((p, j) => {
    p.assignment =
      urgent && j < 12
        ? urgent
        : j < 6
          ? "wood"
          : j < 11
            ? "stone"
            : j < 17
              ? "food"
              : j < 21
                ? "water"
                : "builder";
  });
  clan.decisionAt = w.time;
  const current = w.buildings.some((b) => b.clan === c && !b.complete),
    depot = inventory(w, `depot-${c}`);
  if (
    !current &&
    clan.built < 5 &&
    depot.stock.wood >= 30 &&
    depot.stock.stone >= 18
  ) {
    const required = { ...emptyStock(), wood: 30, stone: 18 },
      n = clan.built;
    const b: Building = {
      id: `house-${c}-${n}`,
      clan: c,
      kind: "house",
      x: CLANS[c].x + Math.cos(n * 1.256) * 38,
      z: CLANS[c].z + Math.sin(n * 1.256) * 38,
      progress: 0,
      complete: false,
      required,
    };
    w.buildings.push(b);
    w.inventories.push({
      id: b.id,
      clan: c,
      label: `Chantier · abri ${n + 1}`,
      stock: emptyStock(),
      reserved: emptyStock(),
    });
    for (const r of RESOURCES) depot.reserved[r] += required[r];
    emit(
      w,
      "building",
      `Un chantier d’abri est ouvert. 30 bois et 18 pierres réservés.`,
      c,
    );
  }
}
function move(w: World, p: Person, x: number, z: number, dt: number) {
  const dx = x - p.x,
    dz = z - p.z,
    d = Math.hypot(dx, dz);
  const factor = w.weather === "snow" ? 0.55 : w.weather === "storm" ? 0.65 : 1;
  const distance = p.speed * factor * (0.45 + (0.55 * p.energy) / 100) * dt;
  if (d <= distance) {
    p.x = x;
    p.z = z;
    return true;
  }
  p.x += (dx / d) * distance;
  p.z += (dz / d) * distance;
  return false;
}
function returnHome(w: World, p: Person, dt: number) {
  const c = CLANS[p.clan];
  if (!move(w, p, c.x, c.z, dt)) return;
  const bag = inventory(w, p.id);
  for (const r of RESOURCES)
    if (bag.stock[r] > 0) transfer(w, p.id, `depot-${p.clan}`, r, bag.stock[r]);
  p.phase = "seek";
  p.target = null;
}
function workBuilder(w: World, p: Person, dt: number) {
  const b = w.buildings.find((b) => b.clan === p.clan && !b.complete),
    home = CLANS[p.clan];
  if (!b) {
    p.role = "wood";
    p.phase = "seek";
    return;
  }
  const depot = inventory(w, `depot-${p.clan}`),
    site = inventory(w, b.id),
    bag = inventory(w, p.id);
  if (p.phase === "deliver") {
    if (move(w, p, b.x, b.z, dt)) {
      for (const r of RESOURCES)
        if (bag.stock[r]) transfer(w, p.id, b.id, r, bag.stock[r]);
      p.phase = "build";
    }
    return;
  }
  if (p.phase === "build") {
    if (!move(w, p, b.x, b.z, dt)) return;
    const supplied = RESOURCES.every((r) => site.stock[r] >= b.required[r]);
    if (!supplied) {
      p.phase = "supply";
      return;
    }
    b.progress = Math.min(1, b.progress + dt * (0.006 + p.building * 0.00008));
    p.energy = Math.max(0, p.energy - dt * 0.12);
    p.experience += dt * 0.1;
    if (b.progress >= 1) {
      for (const r of RESOURCES)
        if (b.required[r]) consume(w, b.id, r, b.required[r]);
      b.complete = true;
      w.clans[p.clan].built++;
      site.label = `Abri ${w.clans[p.clan].built}`;
      emit(
        w,
        "building",
        `Abri terminé : les matériaux ont été consommés. Il améliore le repos au village.`,
        p.clan,
      );
      remember(p, "Participation à la construction d’un abri.");
      p.phase = "seek";
    }
    return;
  }
  if (!move(w, p, home.x, home.z, dt)) return;
  const r = RESOURCES.find((r) => depot.reserved[r] > 0);
  if (r) {
    transfer(w, depot.id, p.id, r, Math.min(6, depot.reserved[r]), true);
    p.phase = "deliver";
  } else p.phase = "build";
}
function updatePerson(w: World, p: Person, dt: number) {
  if (!p.alive) return;
  const bag = inventory(w, p.id),
    home = CLANS[p.clan];
  p.hunger = Math.min(100, p.hunger + dt * 0.09);
  p.thirst = Math.min(100, p.thirst + dt * (w.weather === "heat" ? 0.2 : 0.12));
  p.energy = Math.max(0, p.energy - dt * 0.025);
  if (p.hunger > 90 || p.thirst > 90)
    p.health = Math.max(0, p.health - dt * 0.45);
  if (p.health <= 0) {
    p.alive = false;
    if (RESOURCES.some((r) => bag.stock[r] > 0)) {
      const id = `grave-${p.id}`;
      w.inventories.push({
        id,
        clan: p.clan,
        label: `Dépôt au sol · ${p.name}`,
        stock: emptyStock(),
        reserved: emptyStock(),
      });
      for (const r of RESOURCES)
        if (bag.stock[r]) transfer(w, p.id, id, r, bag.stock[r]);
    }
    emit(
      w,
      "death",
      `${p.name} est mort. Son identité et son histoire sont conservées.`,
      p.clan,
    );
    remember(p, "Décès.");
    return;
  }
  const needs =
    p.hunger > 48 ||
    p.thirst > 48 ||
    p.energy < 16 ||
    p.phase === "rest" ||
    w.weather === "storm";
  // Finish an already loaded construction delivery before switching to survival.
  if (
    needs &&
    !(p.phase === "deliver" && RESOURCES.some((r) => bag.stock[r] > 0))
  ) {
    if (!move(w, p, home.x, home.z, dt)) {
      p.emotion =
        w.weather === "storm" ? "Cherche un abri" : "Retour aux réserves";
      return;
    }
    // Gathered resources are deposited before consumption.
    for (const r of RESOURCES)
      if (bag.stock[r]) transfer(w, p.id, `depot-${p.clan}`, r, bag.stock[r]);
    if (p.hunger > 30 && consume(w, `depot-${p.clan}`, "food", 1))
      p.hunger = Math.max(0, p.hunger - 30);
    if (p.thirst > 30 && consume(w, `depot-${p.clan}`, "water", 1))
      p.thirst = Math.max(0, p.thirst - 35);
    p.phase = "rest";
    p.energy = Math.min(
      100,
      p.energy + dt * (w.clans[p.clan].built > 0 ? 3 : 1.6),
    );
    if (p.hunger < 50 && p.thirst < 50)
      p.health = Math.min(100, p.health + dt * 0.06);
    p.emotion = w.weather === "storm" ? "À l’abri du village" : "Se repose";
    if (p.energy > 85 && w.weather !== "storm") {
      p.phase = "seek";
      p.target = null;
    }
    return;
  }
  p.emotion = p.hunger > 70 ? "Affamé" : p.energy < 30 ? "Fatigué" : "Confiant";
  if (p.phase === "seek") {
    p.role = p.assignment;
    if (
      p.role === "builder" &&
      !w.buildings.some((b) => b.clan === p.clan && !b.complete)
    )
      p.role = "wood";
  }
  if (p.role === "builder") {
    workBuilder(w, p, dt);
    return;
  }
  if (p.phase === "return") {
    returnHome(w, p, dt);
    return;
  }
  if (p.phase === "seek" || !p.target) {
    const role = p.role;
    let best: World["nodes"][number] | undefined,
      dist = Infinity;
    for (const n of w.nodes)
      if (n.kind === role && n.quantity > 0) {
        const d = Math.hypot(n.x - p.x, n.z - p.z);
        if (d < dist && Math.hypot(n.x - home.x, n.z - home.z) < 175) {
          dist = d;
          best = n;
        }
      }
    if (!best) {
      p.role = p.role === "food" ? "wood" : "food";
      p.target = null;
      return;
    }
    p.target = best.id;
    p.phase = "travel";
    p.work = 0;
  }
  const node = w.nodes.find((n) => n.id === p.target);
  if (!node || node.quantity <= 0) {
    p.target = null;
    p.phase = "seek";
    return;
  }
  if (p.phase === "travel") {
    if (move(w, p, node.x, node.z, dt)) p.phase = "work";
    return;
  }
  if (p.phase === "work") {
    p.work += dt * (0.6 + p.harvesting / 100);
    p.energy = Math.max(0, p.energy - dt * 0.15);
    if (p.work >= 3) {
      const q = Math.min(6, node.quantity);
      node.quantity -= q;
      bag.stock[node.kind] += q;
      w.clans[p.clan].flows.harvested[node.kind] += q;
      transaction(w, "harvest", node.id, p.id, node.kind, q);
      p.experience += q;
      p.phase = "return";
      p.work = 0;
    }
  }
}
export function step(w: World, dt = STEP) {
  if (dt !== STEP) throw new Error("Pas de simulation non pris en charge.");
  w.time += dt;
  w.hour = (w.hour + (dt * 24) / w.dayLength) % 24;
  for (const c of w.clans) if (w.time - c.decisionAt >= 8) decide(w, c.id);
  for (const p of w.people) updatePerson(w, p, dt);
  if (
    w.weather === "rain" &&
    Math.floor(w.time / 10) !== Math.floor((w.time - dt) / 10)
  )
    for (const n of w.nodes)
      if (n.kind === "water")
        n.quantity = Math.min(n.capacity, n.quantity + 10);
  if (Math.floor(w.time / 20) !== Math.floor((w.time - dt) / 20)) sample(w);
}
export function applyCommand(w: World, cmd: Command) {
  if (cmd.type === "weather") {
    if (!["clear", "rain", "storm", "snow", "heat"].includes(cmd.weather))
      throw new Error("Climat inconnu.");
    w.weather = cmd.weather;
    emit(w, "divine", `Intervention divine : climat → ${cmd.weather}.`);
  } else if (cmd.type === "hour") {
    if (!Number.isFinite(cmd.hour) || cmd.hour < 0 || cmd.hour >= 24)
      throw new Error("Heure invalide.");
    w.hour = cmd.hour;
    emit(w, "divine", `Intervention divine : heure solaire → ${cmd.hour} h.`);
  } else if (cmd.type === "resource") {
    validQuantity(cmd.quantity);
    if (
      !RESOURCES.includes(cmd.resource) ||
      !Number.isInteger(cmd.clan) ||
      cmd.clan < 0 ||
      cmd.clan > 3
    )
      throw new Error("Ressource ou clan invalide.");
    const i = inventory(w, `depot-${cmd.clan}`);
    if (i.stock[cmd.resource] + cmd.quantity > 1_000_000_000)
      throw new Error("Capacité comptable dépassée.");
    i.stock[cmd.resource] += cmd.quantity;
    w.clans[cmd.clan].flows.divine[cmd.resource] += cmd.quantity;
    transaction(w, "divine", null, i.id, cmd.resource, cmd.quantity);
    emit(
      w,
      "divine",
      `Don de ${cmd.quantity} ${cmd.resource} à la réserve des ${CLANS[cmd.clan].name}.`,
      cmd.clan,
    );
  } else if (cmd.type === "heal") {
    const p = w.people.find((p) => p.id === cmd.person && p.alive);
    if (!p) throw new Error("Personnage vivant introuvable.");
    p.health = 100;
    emit(w, "divine", `${p.name} a reçu un soin divin.`, p.clan);
  } else if (cmd.type === "transfer") {
    if (
      ![cmd.from, cmd.to].every(
        (c) => Number.isInteger(c) && c >= 0 && c < 4,
      ) ||
      !RESOURCES.includes(cmd.resource)
    )
      throw new Error("Transfert invalide.");
    transfer(
      w,
      `depot-${cmd.from}`,
      `depot-${cmd.to}`,
      cmd.resource,
      cmd.quantity,
    );
    emit(
      w,
      "divine",
      `Transfert divin : ${cmd.quantity} ${cmd.resource}, ${CLANS[cmd.from].name} → ${CLANS[cmd.to].name}.`,
    );
  } else throw new Error("Commande inconnue.");
}
export function parseWorld(input: unknown): World {
  const w = WorldSchema.parse(input);
  const unique = (a: string[]) => new Set(a).size === a.length;
  if (
    !unique(w.people.map((p) => p.name)) ||
    !unique(w.people.map((p) => p.id)) ||
    !unique(w.inventories.map((i) => i.id)) ||
    !unique(w.nodes.map((n) => n.id)) ||
    !unique(w.buildings.map((b) => b.id))
  )
    throw new Error("Identifiants dupliqués.");
  for (let c = 0; c < 4; c++) {
    const members = w.people.filter((p) => p.clan === c);
    if (
      members.length !== 25 ||
      members.filter((p) => p.leader).length !== 1 ||
      w.clans[c].id !== c
    )
      throw new Error("Population ou clan invalide.");
    CLANS[c].names.split("|").forEach((name, j) => {
      const p = members.find((p) => p.id === `p-${c}-${j}`);
      if (!p || p.name !== name || p.leader !== (j === 0))
        throw new Error("Identité officielle modifiée.");
    });
    if (inventory(w, `depot-${c}`).clan !== c)
      throw new Error("Propriétaire du dépôt invalide.");
    const built = w.buildings.filter((b) => b.clan === c && b.complete).length;
    if (
      built !== w.clans[c].built ||
      w.buildings.filter((b) => b.clan === c && !b.complete).length > 1
    )
      throw new Error("État des constructions incohérent.");
  }
  for (const i of w.inventories)
    for (const r of RESOURCES)
      if (i.reserved[r] > i.stock[r])
        throw new Error("Réservation supérieure au stock.");
  for (const p of w.people) {
    if (inventory(w, p.id).clan !== p.clan)
      throw new Error("Propriétaire du sac invalide.");
    if (p.target && !w.nodes.some((n) => n.id === p.target))
      throw new Error("Cible inconnue.");
    if (p.alive !== p.health > 0) throw new Error("État vital incohérent.");
  }
  for (const n of w.nodes)
    if (
      n.quantity > n.capacity ||
      Math.abs(n.x) > WORLD_LIMIT ||
      Math.abs(n.z) > WORLD_LIMIT
    )
      throw new Error("Gisement invalide.");
  for (const b of w.buildings) {
    if (inventory(w, b.id).clan !== b.clan || b.complete !== (b.progress === 1))
      throw new Error("Chantier incohérent.");
    for (const r of RESOURCES)
      if (b.required[r] !== (r === "wood" ? 30 : r === "stone" ? 18 : 0))
        throw new Error("Plan de construction invalide.");
  }
  return w;
}
export function cloneWorld(w: World) {
  return structuredClone(w);
}
