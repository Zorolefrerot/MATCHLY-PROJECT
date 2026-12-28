import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createWorld,
  parseWorld,
  step,
  transfer,
  inventory,
  totals,
  applyCommand,
  STEP,
} from "../src/core/simulation";
import { CLANS, RESOURCES, emptyStock } from "../src/core/catalog";
import type { World } from "../src/core/model";
const advance = (w: World, seconds: number) => {
  for (let i = 0; i < seconds / STEP; i++) step(w);
};

test("100 identités officielles uniques, 25/clan, quatre chefs inclus et territoires éloignés", () => {
  const w = createWorld();
  assert.equal(w.people.length, 100);
  assert.equal(new Set(w.people.map((p) => p.name)).size, 100);
  for (let c = 0; c < 4; c++) {
    const members = w.people.filter((p) => p.clan === c);
    assert.equal(members.length, 25);
    assert.deepEqual(
      members.map((p) => p.name),
      CLANS[c].names.split("|"),
    );
    assert.equal(members.filter((p) => p.leader).length, 1);
  }
  for (let c = 0; c < 4; c++)
    for (let d = c + 1; d < 4; d++)
      assert.ok(
        Math.hypot(CLANS[c].x - CLANS[d].x, CLANS[c].z - CLANS[d].z) > 400,
      );
  assert.doesNotThrow(() => parseWorld(w));
});
test("transfert atomique, conservation, réservation non dupliquée et refus sans mutation", () => {
  const w = createWorld(),
    initial = totals(w, 0).total.wood;
  inventory(w, "depot-0").reserved.wood = 10;
  assert.equal(totals(w, 0).available.wood, initial - 10);
  transfer(w, "depot-0", "p-0-1", "wood", 6);
  assert.equal(totals(w, 0).total.wood, initial);
  assert.equal(totals(w, 0).carried.wood, 6);
  const before = JSON.stringify(w);
  assert.throws(() => transfer(w, "depot-0", "p-0-1", "wood", 3));
  assert.equal(JSON.stringify(w), before);
  transfer(w, "depot-0", "p-0-2", "wood", 5, true);
  assert.equal(inventory(w, "depot-0").reserved.wood, 5);
  assert.equal(totals(w, 0).total.wood, initial);
  for (const q of [-1, 0, 0.5, NaN, Infinity])
    assert.throws(() => transfer(w, "depot-0", "p-0-1", "food", q));
});
test("les habitants bougent, épuisent les gisements, transportent et construisent avec consommation réelle", () => {
  const w = createWorld(),
    positions = w.people.map((p) => [p.x, p.z]);
  const totalWoodNodes = w.nodes
    .filter((n) => n.kind === "wood")
    .reduce((s, n) => s + n.quantity, 0);
  advance(w, 240);
  assert.ok(
    w.people.filter(
      (p, i) => Math.hypot(p.x - positions[i][0], p.z - positions[i][1]) > 5,
    ).length > 60,
  );
  assert.ok(
    w.nodes
      .filter((n) => n.kind === "wood")
      .reduce((s, n) => s + n.quantity, 0) < totalWoodNodes,
  );
  assert.ok(
    w.transactions.some(
      (t) => t.kind === "transfer" && t.from?.startsWith("p-"),
    ),
  );
  assert.ok(w.clans.every((c) => c.built > 0));
  for (const c of w.clans) {
    const t = totals(w, c.id).total;
    assert.equal(t.wood, 18 + c.flows.harvested.wood - c.flows.consumed.wood);
    assert.equal(t.stone, 8 + c.flows.harvested.stone - c.flows.consumed.stone);
    assert.equal(c.flows.consumed.wood, c.built * 30);
    assert.equal(c.flows.consumed.stone, c.built * 18);
  }
  assert.doesNotThrow(() => parseWorld(w));
});
test("sauvegarde complète et reprise reproductible sur 60 secondes", () => {
  const a = createWorld(184);
  advance(a, 120);
  const b = parseWorld(JSON.parse(JSON.stringify(a)));
  assert.deepEqual(a, b);
  advance(a, 60);
  advance(b, 60);
  assert.deepEqual(a, b);
});
test("rejet des sauvegardes corrompues, identités modifiées et réservations impossibles", () => {
  const w = createWorld();
  assert.throws(() => parseWorld({ ...w, version: 99 }));
  const changed = structuredClone(w);
  changed.people[1].name = "Intrus";
  assert.throws(() => parseWorld(changed));
  const reserved = structuredClone(w);
  reserved.inventories[0].reserved.wood = 999;
  assert.throws(() => parseWorld(reserved));
  const coord = structuredClone(w);
  coord.people[1].x = Infinity;
  assert.throws(() => parseWorld(coord));
  const badOwner = structuredClone(w);
  badOwner.inventories[1].clan = 1;
  assert.throws(() => parseWorld(badOwner));
});
test("interventions divines et transfert interclan utilisent les stocks et la chronique", () => {
  const w = createWorld(),
    before = totals(w, 0).total.wood;
  applyCommand(w, {
    type: "resource",
    clan: 0,
    resource: "wood",
    quantity: 50,
  });
  assert.equal(totals(w, 0).total.wood, before + 50);
  applyCommand(w, {
    type: "transfer",
    from: 0,
    to: 1,
    resource: "wood",
    quantity: 20,
  });
  assert.equal(totals(w, 0).total.wood, before + 30);
  assert.equal(totals(w, 1).total.wood, 38);
  const state = JSON.stringify(w);
  assert.throws(() =>
    applyCommand(w, {
      type: "resource",
      clan: 0,
      resource: "wood",
      quantity: NaN,
    }),
  );
  assert.equal(JSON.stringify(w), state);
  assert.equal(w.events.filter((e) => e.kind === "divine").length, 2);
});
test("la météo a des conséquences : neige, soif, sources et refuge", () => {
  const clear = createWorld(),
    snow = createWorld(),
    heat = createWorld(),
    rain = createWorld(),
    storm = createWorld();
  snow.weather = "snow";
  heat.weather = "heat";
  rain.weather = "rain";
  storm.weather = "storm";
  const source = rain.nodes.find((n) => n.kind === "water")!;
  source.quantity = 100;
  advance(clear, 10);
  advance(snow, 10);
  advance(heat, 10);
  advance(rain, 10);
  advance(storm, 10);
  assert.ok(heat.people[0].thirst > clear.people[0].thirst);
  assert.ok(source.quantity > 100);
  assert.ok(storm.people.some((p) => p.phase === "rest"));
  assert.notEqual(clear.people[0].x, snow.people[0].x);
});
test("famine, décès, identité conservée et dépôt du sac sans création de ressources", () => {
  const w = createWorld(),
    p = w.people[1];
  p.health = 0.1;
  p.hunger = 100;
  p.thirst = 100;
  inventory(w, p.id).stock.wood = 12;
  const before = totals(w, 0).total.wood;
  step(w);
  assert.equal(p.alive, false);
  assert.equal(p.name, "Astra");
  assert.equal(totals(w, 0).total.wood, before);
  assert.equal(inventory(w, `grave-${p.id}`).stock.wood, 12);
  assert.ok(w.events.some((e) => e.kind === "death"));
  assert.doesNotThrow(() => parseWorld(w));
});
test("endurance : 1 heure simulée, stocks non négatifs et compteurs physiques exacts", () => {
  const w = createWorld();
  advance(w, 3600);
  assert.equal(w.time, 3600);
  assert.ok(w.samples.length <= 180);
  assert.ok(w.transactions.length <= 2000);
  assert.ok(w.events.length <= 400);
  for (const c of w.clans) {
    const t = totals(w, c.id);
    for (const r of RESOURCES) {
      assert.equal(t.total[r], t.carried[r] + t.stored[r]);
      assert.equal(t.available[r] + t.reserved[r], t.total[r]);
    }
  }
  for (const i of w.inventories)
    for (const r of RESOURCES) {
      assert.ok(i.stock[r] >= 0);
      assert.ok(i.reserved[r] >= 0);
      assert.ok(i.reserved[r] <= i.stock[r]);
    }
  assert.doesNotThrow(() => parseWorld(w));
});
test("même graine, mêmes résultats ; graines distinctes, mondes distincts", () => {
  const a = createWorld(12),
    b = createWorld(12),
    c = createWorld(13);
  advance(a, 20);
  advance(b, 20);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.nodes, c.nodes);
  assert.deepEqual(
    emptyStock(),
    Object.fromEntries(RESOURCES.map((r) => [r, 0])),
  );
});

test("les chefs mettent en file de nouveaux ordres sans effacer le transport courant", () => {
  const w = createWorld();
  const depot = inventory(w, "depot-0");
  depot.stock.food = 0;
  const p = w.people[0];
  p.phase = "return";
  p.target = w.nodes[0].id;
  inventory(w, p.id).stock.wood = 6;
  advance(w, 8);
  assert.equal(p.assignment, "food");
  assert.ok(w.clans[0].goal.includes("nourriture"));
  assert.ok(w.clans[1].goal.includes("Récolter"));
  assert.ok(totals(w, 0).total.wood >= 24);
});
test("les graines invalides sont refusées avant création", () => {
  for (const seed of [-1, 1.5, NaN, Infinity, 1_000_000_000])
    assert.throws(() => createWorld(seed));
});
