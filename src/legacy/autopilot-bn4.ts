// Legacy BN4-specific autopilot experiment. Current entry point: src/autopilot-v2.ts.
import type { NS, FactionName, ProgramName, UniversityClassType, UniversityLocationName } from "@ns";
import { rootAll } from "../lib/engine";
import { findBestTarget } from "../framework/common/targeting";

const PROGRAMS : ProgramName[]  = [
  "BruteSSH.exe",
  "FTPCrack.exe",
  "relaySMTP.exe",
  "HTTPWorm.exe",
  "SQLInject.exe",
];

export async function main(ns: NS): Promise<void> {
  while (true) {
    await joinInvitations(ns);
    await earlyStudy(ns);
    await buyPrograms(ns);

    rootAll(ns);

    const hacking = ns.getHackingLevel();
    const homeRam = ns.getServerMaxRam("home");
    const target = findBestTarget(ns, "money") ?? "n00dles";

    if (hacking < 50) {
      ensureRunning(ns, "loop.js", ["n00dles"]);
    } else if (homeRam < 256) {
      ensureRunning(ns, "loop.js", [target]);
    } else if (homeRam < 1024 || hacking < 500) {
      ensureRunning(ns, "bootstrap.js", []);
    } else {
      ensureRunning(ns, "batch-manager.js", [target, 0.05, 3000, 16]);
    }

    await workFaction(ns);

    await ns.sleep(30_000);
  }
}

async function earlyStudy(ns: NS): Promise<void> {
  if (ns.getHackingLevel() >= 50) return;

  const t : UniversityClassType = "Computer Science";
  const u : UniversityLocationName = "Rothman University";

  ns.singularity.travelToCity("Sector-12");
  ns.singularity.universityCourse(u, t, false);
}

async function buyPrograms(ns: NS): Promise<void> {
  if (!ns.hasTorRouter()) {
    ns.singularity.purchaseTor();
  }

  for (const program of PROGRAMS) {
    if (!ns.fileExists(program, "home")) {
      ns.singularity.purchaseProgram(program);
    }
  }
}

async function joinInvitations(ns: NS): Promise<void> {
  for (const faction of ns.singularity.checkFactionInvitations()) {
    ns.singularity.joinFaction(faction);
  }
}

async function workFaction(ns: NS): Promise<void> {
  const priorities: FactionName[] = [
    "Daedalus",
    "BitRunners",
    "The Black Hand",
    "NiteSec",
    "CyberSec",
  ];

  const joined = ns.getPlayer().factions as FactionName[];

  for (const faction of priorities) {
    if (joined.includes(faction)) {
      ns.singularity.workForFaction(faction, "hacking", false);
      return; 
    }
  }
}

function ensureRunning(ns: NS, script: string, args: (string | number | boolean)[]): void {
  const isRunning = ns
    .ps("home")
    .some((p) => p.filename === script && JSON.stringify(p.args) === JSON.stringify(args));

  if (!isRunning && ns.fileExists(script, "home")) {
    ns.run(script, 1, ...args);
  }
}
