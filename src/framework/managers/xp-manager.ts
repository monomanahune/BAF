import type { NS } from "@ns";
import { runXpEngine } from "../engines/xp-engine";

export interface XpManagerOptions {
  target: string;
  ramBudget: number;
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
