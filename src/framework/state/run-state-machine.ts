import type { NS } from "@ns";
import { RunPhase, RunState } from "./run-state";
import { GameContext } from "../context/game-context";
import { buildAugmentationPlan } from "../augmentations/augmentation-planner";
import { analyzeAugmentationPlan } from "../augmentations/augmentation-analyzer";
import { hasSingularityAccess } from "../common/singularity";

const PROGRAMS = [
  "BruteSSH.exe",
  "FTPCrack.exe",
  "relaySMTP.exe",
  "HTTPWorm.exe",
  "SQLInject.exe",
];

export function determineRunState(ns: NS, ctx: GameContext): RunState {
  const hacking = ns.getHackingLevel();
  const money = ns.getServerMoneyAvailable("home");
  const hasAllPrograms = PROGRAMS.every((p) => ns.fileExists(p, "home"));
  const factions = ns.getPlayer().factions;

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

  // Important: Daedalus comes BEFORE augmentation rush.
  // Otherwise cheap city/faction augmentations can hijack the run.
  if (!factions.includes("Daedalus")) {
    if (money >= 100_000_000_000 && hacking >= 2200) {
      return {
        phase: RunPhase.DaedalusRush,
        reason: "Close to Daedalus conditions; prioritize hacking XP and invitations.",
      };
    }

    if (hacking >= 2000) {
      return {
        phase: RunPhase.DaedalusRush,
        reason: "Approaching Daedalus; prioritize XP over minor augmentations.",
      };
    }
  }

  if (factions.includes("Daedalus") && hacking >= 2800) {
    return {
      phase: RunPhase.BitNodeRush,
      reason: "Daedalus is available and hacking is high; push toward BitNode completion.",
    };
  }

  if (!hasSingularityAccess(ns)) {
    return {
      phase: RunPhase.FactionProgression,
      reason: "Singularity unavailable; continue balanced progression.",
    };
  }

  const plan = buildAugmentationPlan(ns, ctx.augmentations.getAvailable());
  const analysis = analyzeAugmentationPlan(ns, plan);

  if (analysis.canBuyAll && plan.items.length >= 3) {
    return {
      phase: RunPhase.AugmentationRush,
      reason: "Several planned augmentations are buyable; prepare for purchase/reset.",
    };
  }

  if (analysis.recommendedFaction) {
    return {
      phase: RunPhase.FactionProgression,
      reason: `Need reputation for ${analysis.recommendedFaction}.`,
    };
  }

  return {
    phase: RunPhase.FactionProgression,
    reason: "Default balanced progression.",
  };
}
