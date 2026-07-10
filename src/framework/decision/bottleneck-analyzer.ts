import type { NS } from "@ns";
import { GameContext } from "../context/game-context";
import { buildAugmentationPlan } from "../augmentations/augmentation-planner";
import { analyzeAugmentationPlan } from "../augmentations/augmentation-analyzer";
import { Bottleneck, BottleneckAnalysis } from "./bottleneck";
import { hasSingularityAccess } from "../common/singularity";

const PROGRAMS = [
  "BruteSSH.exe",
  "FTPCrack.exe",
  "relaySMTP.exe",
  "HTTPWorm.exe",
  "SQLInject.exe",
];

export function analyzeBottleneck(ns: NS, ctx: GameContext): BottleneckAnalysis {
  const hacking = ns.getHackingLevel();
  const money = ns.getServerMoneyAvailable("home");
  const factions = ns.getPlayer().factions;

  const hasAllPrograms = PROGRAMS.every((p) => ns.fileExists(p, "home"));

  if (!hasAllPrograms) {
    return {
      bottleneck: Bottleneck.Programs,
      reason: "Missing port opener programs.",
      policy: {
        moneyRatio: 0.85,
        xpRatio: 0.15,
        shareRatio: 0
      }
    };
  } 

  if (!factions.includes("Daedalus")) {
    if (money < 100_000_000_000) {
      return {
        bottleneck: Bottleneck.Money,
        reason: "Need more money for Daedalus invite conditions.",
        policy: {
          moneyRatio: 0.80,
          xpRatio: 0.20,
          shareRatio: 0
        }
      };
    }

    if (hacking < 2500) {
      return {
        bottleneck: Bottleneck.HackingLevel,
        reason: "Need higher hacking level to unlock Daedalus.",
        policy: {
          moneyRatio: 0.05,
          xpRatio: 0.95,
          shareRatio: 0
        }
      };
    }

    return {
      bottleneck: Bottleneck.DaedalusInvite,
      reason: "Daedalus conditions seem close; wait for or trigger invitation.",
      policy: {
        moneyRatio: 0.10,
        xpRatio: 0.80,
        shareRatio: 0.10
      }
    };
  }

  if (!hasSingularityAccess(ns)) {
    return {
      bottleneck: Bottleneck.None,
      reason: "Singularity unavailable; use balanced progression.",
      policy: {
        moneyRatio: 0.55,
        xpRatio: 0.35,
        shareRatio: 0.10,
      },
    };
  }

  const plan = buildAugmentationPlan(ns, ctx.augmentations.getAvailable());
  const analysis = analyzeAugmentationPlan(ns, plan);

  const daedalusGap = analysis.reputationGaps.find(
    (g) => g.faction === "Daedalus"
  );

  if (daedalusGap && money >= plan.totalCost * 0.8) {
    return {
      bottleneck: Bottleneck.Reputation,
      reason: `Need Daedalus reputation: missing ${ns.format.number(
        daedalusGap.missingRep
      )}.`,
      policy: {
        moneyRatio: 0,
        xpRatio: 0,
        shareRatio: 1,
        preferredFaction: "Daedalus",
      }
    };
  }

  if (analysis.missingMoney > 0) {
    return {
      bottleneck: Bottleneck.Money,
      reason: `Need more money for planned augmentations: missing ${ns.format.number(
        analysis.missingMoney
      )}.`,
      policy: {
        moneyRatio: 0.85,
        xpRatio: 0.10,
        shareRatio: 0.05,
        preferredFaction: analysis.recommendedFaction ?? undefined,
      }
    };
  }

  if (analysis.recommendedFaction) {
    return {
      bottleneck: Bottleneck.Reputation,
      reason: `Need reputation for ${analysis.recommendedFaction}.`,
      policy: {
        moneyRatio: 0.10,
        xpRatio: 0.10,
        shareRatio: 0.80,
        preferredFaction: analysis.recommendedFaction,
      }
    };
  }

  if (factions.includes("Daedalus") && hacking >= 3000) {
    return {
      bottleneck: Bottleneck.FinishBitNode,
      reason: "High hacking level and Daedalus available; push toward World Daemon.",
      policy: {
        moneyRatio: 0.20,
        xpRatio: 0.70,
        shareRatio: 0.10
      },
    };
  }

  return {
    bottleneck: Bottleneck.None,
    reason: "No clear bottleneck; balanced progression.",
    policy: {
      moneyRatio: 0.55,
      xpRatio: 0.35,
      shareRatio: 0.10,
      preferredFaction: analysis.recommendedFaction ?? undefined,
    }
  };
}
