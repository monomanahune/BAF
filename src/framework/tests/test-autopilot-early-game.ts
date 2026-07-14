import type { NS } from "@ns";

export async function main(ns: NS): Promise<void> {
  const autopilot = ns.read("autopilot-v2.js") || ns.read("autopilot-v2.ts");
  const bootstrap = ns.read("framework/bootstrap/bootstrap-runtime.js") || ns.read("framework/bootstrap/bootstrap-runtime.ts");

  if (!autopilot.includes("EarlyGameRuntimeCoordinator")) {
    throw new Error("Autopilot must delegate early-game runtime to EarlyGameRuntimeCoordinator.");
  }

  if (autopilot.includes('"n00dles"') || autopilot.includes('"joesguns"')) {
    throw new Error("Autopilot must not hard-code early-game targets.");
  }

  if (autopilot.includes("ns.exec(\"loop.js\"") || autopilot.includes("ns.exec('loop.js'")) {
    throw new Error("Autopilot must not launch loop.js directly.");
  }

  if (bootstrap.includes("EarlyGameRuntimeCoordinator")) {
    throw new Error("Bootstrap must not absorb early-game runtime logic.");
  }

  ns.tprint("[TEST][PASS] autopilot-early-game: delegated coordinator, no target hardcoding, bootstrap unchanged");
  ns.tprint("[TEST] autopilot-early-game: 1/1 PASS.");
}
