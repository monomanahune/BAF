import type { NS } from "@ns";
import { RunPhase, RunState } from "./run-state";
import { getAllServers } from "../common/network";

const PROGRAMS = [
  "BruteSSH.exe",
  "FTPCrack.exe",
  "relaySMTP.exe",
  "HTTPWorm.exe",
  "SQLInject.exe",
];

const WORLD_DAEMON = "w0r1d_d43m0n";

export function determineRunState(ns: NS): RunState {
  const hacking = ns.getHackingLevel();
  const hasAllPrograms = PROGRAMS.every((p) => ns.fileExists(p, "home"));

  if (hacking < 50) {
    return {
      phase: RunPhase.Early,
      reason: "Hacking level is low; prioritize early XP.",
    };
  }

  if (!hasAllPrograms) {
    return {
      phase: RunPhase.ProgramAcquisition,
      reason: "Missing port openers; prioritize money.",
    };
  }

  const worldDaemon = observeWorldDaemon(ns);
  if (worldDaemon.reachable) {
    if (worldDaemon.requiredHackingLevel === null) {
      return {
        phase: RunPhase.BitNodeRush,
        reason: "WorldDaemon is visible; required hacking level is unknown, so prioritize final BitNode progression.",
      };
    }

    if (hacking < worldDaemon.requiredHackingLevel) {
      return {
        phase: RunPhase.BitNodeRush,
        reason: `WorldDaemon is visible; hacking level ${hacking}/${worldDaemon.requiredHackingLevel}, prioritize final XP.`,
      };
    }

    return {
      phase: RunPhase.BitNodeRush,
      reason: "WorldDaemon is visible and hacking requirement is satisfied; push toward final backdoor.",
    };
  }

  return {
    phase: RunPhase.FactionProgression,
    reason: "Slice 1 keeps a balanced tactical policy; faction and augmentation resolution remain in later recovery slices.",
  };
}

function observeWorldDaemon(ns: NS): {
  readonly reachable: boolean;
  readonly requiredHackingLevel: number | null;
} {
  const reachable = getAllServers(ns).includes(WORLD_DAEMON);
  if (!reachable) return { reachable: false, requiredHackingLevel: null };

  try {
    return {
      reachable: true,
      requiredHackingLevel: ns.getServerRequiredHackingLevel(WORLD_DAEMON),
    };
  } catch {
    return { reachable: true, requiredHackingLevel: null };
  }
}
