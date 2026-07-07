import type { NS } from "@ns";
import type { ProgressRates } from "./progress-analyzer";
import type { ProgressSnapshot } from "./progress-snapshot";

export interface EtaPrediction {
  target: string;
  currentValue: number;
  targetValue: number;
  remaining: number;
  etaSeconds: number | null;
  mode: "exact-formulas" | "empirical";
}

export function predictHackingLevelEta(
  ns: NS,
  snapshot: ProgressSnapshot,
  rates: ProgressRates,
  targetLevel: number
): EtaPrediction {
  const remainingLevels = Math.max(0, targetLevel - snapshot.hackingLevel);

  return {
    target: "hacking-level",
    currentValue: snapshot.hackingLevel,
    targetValue: targetLevel,
    remaining: remainingLevels,
    etaSeconds:
      rates.hackingLevelsPerSecond > 0
        ? remainingLevels / rates.hackingLevelsPerSecond
        : null,
    mode: "empirical",
  };
}

export function predictMoneyEta(
  snapshot: ProgressSnapshot,
  rates: ProgressRates,
  targetMoney: number
): EtaPrediction {
  const remaining = Math.max(0, targetMoney - snapshot.money);

  return {
    target: "money",
    currentValue: snapshot.money,
    targetValue: targetMoney,
    remaining,
    etaSeconds:
      rates.moneyPerSecond > 0 ? remaining / rates.moneyPerSecond : null,
    mode: "empirical",
  };
}

export function predictDaedalusRepEta(
  snapshot: ProgressSnapshot,
  rates: ProgressRates,
  targetRep: number
): EtaPrediction {
  const remaining = Math.max(0, targetRep - snapshot.daedalusRep);

  return {
    target: "daedalus-rep",
    currentValue: snapshot.daedalusRep,
    targetValue: targetRep,
    remaining,
    etaSeconds:
      rates.daedalusRepPerSecond > 0
        ? remaining / rates.daedalusRepPerSecond
        : null,
    mode: "empirical",
  };
}

function hasFormulas(ns: NS): boolean {
  return ns.fileExists("Formulas.exe", "home");
}