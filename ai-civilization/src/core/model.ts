import { z } from "zod";
import { RESOURCES, type Stock } from "./catalog";
const finite = z.number().finite();
const amount = finite.int().min(0).max(1_000_000_000);
const unit = finite.min(0).max(100);
const position = finite.min(-590).max(590);
export const StockSchema = z
  .object(
    Object.fromEntries(RESOURCES.map((r) => [r, amount])) as Record<
      (typeof RESOURCES)[number],
      typeof amount
    >,
  )
  .strict();
const clanId = z.number().int().min(0).max(3);
const InventorySchema = z.object({
  id: z.string().max(80),
  clan: clanId,
  label: z.string().max(100),
  stock: StockSchema,
  reserved: StockSchema,
});
const PersonSchema = z.object({
  id: z.string(),
  name: z.string().max(60),
  clan: clanId,
  leader: z.boolean(),
  x: position,
  z: position,
  health: unit,
  hunger: unit,
  thirst: unit,
  energy: unit,
  strength: unit,
  intelligence: unit,
  building: unit,
  harvesting: unit,
  combat: unit,
  speed: finite.min(1).max(30),
  experience: finite.min(0),
  loyalty: unit,
  personality: z.enum(["prudent", "audacieux", "sociable", "méthodique"]),
  emotion: z.string().max(80),
  role: z.enum(["wood", "stone", "food", "water", "builder"]),
  assignment: z.enum(["wood", "stone", "food", "water", "builder"]),
  phase: z.enum([
    "seek",
    "travel",
    "work",
    "return",
    "rest",
    "supply",
    "deliver",
    "build",
  ]),
  target: z.string().nullable(),
  work: finite.min(0),
  alive: z.boolean(),
  history: z.array(z.string().max(160)).max(30),
});
const NodeSchema = z.object({
  id: z.string(),
  kind: z.enum(["wood", "stone", "food", "water"]),
  x: position,
  z: position,
  quantity: amount,
  capacity: amount,
});
const BuildingSchema = z.object({
  id: z.string(),
  clan: clanId,
  kind: z.literal("house"),
  x: position,
  z: position,
  progress: finite.min(0).max(1),
  complete: z.boolean(),
  required: StockSchema,
});
const ClanSchema = z.object({
  id: clanId,
  goal: z.string().max(300),
  decisionAt: finite.min(0),
  built: amount,
  flows: z.object({
    harvested: StockSchema,
    produced: StockSchema,
    consumed: StockSchema,
    lost: StockSchema,
    divine: StockSchema,
  }),
});
const EventSchema = z.object({
  id: amount,
  time: finite.min(0),
  clan: clanId.nullable(),
  kind: z.enum([
    "founding",
    "decision",
    "building",
    "death",
    "divine",
    "system",
  ]),
  text: z.string().max(400),
});
const TransactionSchema = z.object({
  id: amount,
  time: finite.min(0),
  kind: z.enum(["transfer", "harvest", "consume", "divine"]),
  from: z.string().nullable(),
  to: z.string().nullable(),
  resource: z.enum(RESOURCES),
  quantity: amount,
});
const SampleSchema = z.object({
  time: finite.min(0),
  clans: z.array(StockSchema).length(4),
});
export const WorldSchema = z.object({
  format: z.literal("genesis-world"),
  version: z.literal(1),
  seed: amount,
  rng: amount,
  time: finite.min(0),
  hour: finite.min(0).max(24),
  dayLength: finite.min(60).max(86400),
  weather: z.enum(["clear", "rain", "storm", "snow", "heat"]),
  people: z.array(PersonSchema).length(100),
  clans: z.array(ClanSchema).length(4),
  inventories: z.array(InventorySchema).min(104).max(240),
  nodes: z.array(NodeSchema).max(4000),
  buildings: z.array(BuildingSchema).max(40),
  events: z.array(EventSchema).max(400),
  transactions: z.array(TransactionSchema).max(2000),
  samples: z.array(SampleSchema).max(180),
  sequence: amount,
});
export type World = z.infer<typeof WorldSchema>;
export type Person = World["people"][number];
export type Inventory = World["inventories"][number];
export type Building = World["buildings"][number];
export type Weather = World["weather"];
export type Command =
  | { type: "weather"; weather: Weather }
  | { type: "hour"; hour: number }
  | {
      type: "resource";
      clan: number;
      resource: (typeof RESOURCES)[number];
      quantity: number;
    }
  | { type: "heal"; person: string }
  | {
      type: "transfer";
      from: number;
      to: number;
      resource: (typeof RESOURCES)[number];
      quantity: number;
    };
export type Totals = {
  total: Stock;
  available: Stock;
  reserved: Stock;
  carried: Stock;
  stored: Stock;
};
