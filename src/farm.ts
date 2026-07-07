import type { NS } from "@ns";

export type FarmRole = "hack" | "grow" | "weaken";

export async function main(ns: NS): Promise<void> {
  const role = String(ns.args[0] ?? "hack") as FarmRole;
  const target = String(ns.args[1] ?? "n00dles");

  while (true) {
    if (role === "weaken") {
      await ns.weaken(target);
      continue;
    }

    if (role === "grow") {
      await ns.grow(target);
      continue;
    }

    await ns.hack(target);
  }
}