import type { NS } from "@ns";
import type { RamBudget } from "../scheduler/ram-allocator";
import { runShareEngine } from "../engines/share-engine";

export interface ShareManagerOptions {
  ramBudget: RamBudget;
  homeReservedRam: number;
}

export async function runShareManager(
  ns: NS,
  options: ShareManagerOptions
): Promise<number> {
  return await runShareEngine(
    ns,
    options.ramBudget,
    options.homeReservedRam
  );
}
