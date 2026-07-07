import type { NS } from "@ns";
import { GameContext } from "../context/game-context";
import { determineRunState } from "../state/run-state-machine";

export async function main(ns: NS): Promise<void> {
  const ctx = new GameContext(ns);
  const state = determineRunState(ns, ctx);

  ns.tprint("=== RUN STATE ===");
  ns.tprint(`Phase : ${state.phase}`);
  ns.tprint(`Reason: ${state.reason}`);
}