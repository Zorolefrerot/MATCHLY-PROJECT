import { RESOURCES, emptyStock } from "./catalog";
import type { World, Inventory, Totals } from "./model";

export function inventory(w: World, id: string): Inventory {
  const v = w.inventories.find((v) => v.id === id);
  if (!v) throw new Error(`Inventaire inconnu : ${id}`);
  return v;
}
export function totals(w: World, clan: number): Totals {
  const out: Totals = {
    total: emptyStock(),
    available: emptyStock(),
    reserved: emptyStock(),
    carried: emptyStock(),
    stored: emptyStock(),
  };
  for (const i of w.inventories.filter((i) => i.clan === clan))
    for (const r of RESOURCES) {
      out.total[r] += i.stock[r];
      out.available[r] += i.stock[r] - i.reserved[r];
      out.reserved[r] += i.reserved[r];
      (i.id.startsWith("p-") ? out.carried : out.stored)[r] += i.stock[r];
    }
  return out;
}
