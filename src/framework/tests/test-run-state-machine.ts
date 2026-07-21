import type { NS } from "@ns";
import { GameContext } from "../context/game-context";
import { determineRunState } from "../state/run-state-machine";
import { RunPhase } from "../state/run-state";

export async function main(ns: NS): Promise<void> {
  const ctx = new GameContext(ns);
  const state = determineRunState(ns, ctx);
  runWorldDaemonVisibleRegressionTest();

  ns.tprint("=== RUN STATE ===");
  ns.tprint(`Phase : ${state.phase}`);
  ns.tprint(`Reason: ${state.reason}`);
  ns.tprint("[TEST][PASS] run-state-machine: WorldDaemon visibility enters bitnode-rush without Daedalus.");
}

function runWorldDaemonVisibleRegressionTest(): void {
  const ns = {
    getHackingLevel: () => 4200,
    getServerMoneyAvailable: () => 1_000_000_000_000,
    fileExists: () => true,
    getPlayer: () => ({ factions: [] }),
    scan: (host: string) => {
      if (host === "home") return ["n00dles"];
      if (host === "n00dles") return ["home", "w0r1d_d43m0n"];
      return ["n00dles"];
    },
    getServerRequiredHackingLevel: () => 4500,
  } as unknown as NS;

  const state = determineRunState(ns, {} as GameContext);
  if (state.phase !== RunPhase.BitNodeRush) {
    throw new Error(`Expected WorldDaemon visibility to select bitnode-rush, got ${state.phase}.`);
  }
}
