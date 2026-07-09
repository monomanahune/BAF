import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { runXpEngine } from "../engines/xp-engine";

export interface XpManagerOptions {
  target: string;
  ramBudget: RamBudget;
  homeReservedRam: number;
}

export async function runXpManager(
  ns: NS,
  options: XpManagerOptions
): Promise<number> {
  return await runXpEngine(
    ns,
    options.target,
    options.ramBudget,
    options.homeReservedRam
  );
}
