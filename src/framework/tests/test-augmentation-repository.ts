import type { NS } from "@ns";
import { GameContext } from "../context/game-context";

export async function main(ns: NS): Promise<void> {
  const ctx = new GameContext(ns);
  const repo = ctx.augmentations;

  const all = repo.getAll();
  const owned = repo.getOwned();
  const installed = repo.getInstalled();
  const available = repo.getAvailable();

  ns.tprint(`All visible augmentations: ${all.length}`);
  ns.tprint(`Owned / queued augmentations: ${owned.size}`);
  ns.tprint(`Installed augmentations: ${installed.size}`);
  ns.tprint(`Available augmentations: ${available.length}`);

  for (const aug of available.slice(0, 15)) {
    ns.tprint(
      `${aug.name} | price=${ns.format.number(aug.price)} | rep=${ns.format.number(aug.reputation)} | factions=${aug.factions.join(", ")}`
    );
  }
}