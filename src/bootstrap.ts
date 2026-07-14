import type { NS } from "@ns";
import { main as runBootstrap } from "./framework/bootstrap/bootstrap-entry.js";

// Compatibility entry point kept for existing deployment commands.
// A local wrapper is required because Bitburner 3.0.1 does not normalize
// relative module paths in named re-exports during static RAM calculation.
export async function main(ns: NS): Promise<void> {
  await runBootstrap(ns);
}
