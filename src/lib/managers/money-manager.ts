import type { NS } from "@ns";
import { getRootedServers } from "../../framework/common/network";

const MONEY_ENGINE_SCRIPTS = [
  "bootstrap.js",
  "batch-manager.js",
  "deploy-all.js",
  "loop.js",
  "farm.js",
  "prepare.js",
  "grow-once.js",
  "hack-once.js",
  "weaken-once.js",
];

export function ensureMoneyManager(
  ns: NS,
  target: string,
  homeReservedRam: number
): void {
  const hacking = ns.getHackingLevel();
  const homeRam = ns.getServerMaxRam("home");

  if (homeRam >= 1024 && hacking >= 700) {
    ensureOnlyMoneyEngine(ns, "batch-manager.js", [
      target,
      0.03,
      3000,
      homeReservedRam,
    ]);
    return;
  }

  ensureOnlyMoneyEngine(ns, "deploy-all.js", [
    "loop.js",
    true,
    target,
    homeReservedRam,
  ]);
}

function ensureOnlyMoneyEngine(
  ns: NS,
  script: string,
  args: (string | number | boolean)[]
): void {
  const alreadyRunning = ns.ps("home").some(
    (p) =>
      p.filename === script &&
      JSON.stringify(p.args) === JSON.stringify(args)
  );

  if (alreadyRunning) return;

  stopMoneyEngineEverywhere(ns);

  ns.run(script, 1, ...args);
}

function stopMoneyEngineEverywhere(ns: NS): void {
  for (const server of getRootedServers(ns)) {
    for (const process of ns.ps(server)) {
      if (MONEY_ENGINE_SCRIPTS.includes(process.filename)) {
        ns.kill(process.pid);
      }
    }
  }
}
