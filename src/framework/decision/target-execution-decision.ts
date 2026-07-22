import type { NS } from "@ns";
import { calculateBatchThreads } from "../common/batching";
import { getTargetScores } from "../common/targeting";
import type { RuntimeCapabilitySet } from "../context/runtime-capability";
import { getRuntimeCapability } from "../context/runtime-capability";

export type TacticalPurpose = "money" | "xp";
export type TacticalExecutionMode =
  | "lightweight-fallback"
  | "prepare"
  | "money-engine"
  | "xp-engine"
  | "batch";

export interface TargetExecutionCandidate {
  readonly target: string;
  readonly mode: TacticalExecutionMode;
  readonly prepared: boolean;
  readonly preparationRam: number;
  readonly ramRequirement: number;
  readonly expectedMoneyPerSecond: number;
  readonly expectedXpPerSecond: number;
  readonly score: number;
  readonly explanation: string;
}

export interface TargetExecutionDecision {
  readonly tacticalPurpose: TacticalPurpose;
  readonly target: string | null;
  readonly executionMode: TacticalExecutionMode | null;
  readonly preparationRequired: boolean;
  readonly expectedMoneyPerSecond: number;
  readonly expectedXpPerSecond: number;
  readonly ramRequirement: number;
  readonly availableRam: number;
  readonly candidates: readonly TargetExecutionCandidate[];
  readonly exclusions: readonly { readonly target: string; readonly reason: string }[];
  readonly retainedCurrentTarget: boolean;
  readonly improvementRatio: number | null;
  readonly explanation: string;
}

export interface TargetExecutionDecisionOptions {
  readonly purpose: TacticalPurpose;
  readonly availableRam: number;
  readonly capabilities: RuntimeCapabilitySet;
  readonly moneyThreshold?: number;
  readonly securityTolerance?: number;
  readonly currentDecision?: TargetExecutionDecision | null;
  readonly minimumTargetImprovementRatio?: number;
}

export function selectTargetExecutionDecision(
  ns: NS,
  options: TargetExecutionDecisionOptions
): TargetExecutionDecision {
  const moneyThreshold = options.moneyThreshold ?? 0.95;
  const securityTolerance = options.securityTolerance ?? 1;
  const candidates: TargetExecutionCandidate[] = [];
  const exclusions: { target: string; reason: string }[] = [];

  for (const score of getTargetScores(ns).sort((a, b) => a.server.localeCompare(b.server))) {
    try {
      const candidate = evaluateTarget(
        ns,
        score.server,
        score.moneyScore,
        score.xpScore,
        options,
        moneyThreshold,
        securityTolerance
      );
      if (candidate) candidates.push(candidate);
      else exclusions.push({ target: score.server, reason: "No affordable compatible execution mode." });
    } catch (error) {
      exclusions.push({
        target: score.server,
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  candidates.sort(compareCandidates);
  exclusions.sort((a, b) => a.target.localeCompare(b.target));
  const selection = applyTargetHysteresis(
    candidates,
    options.purpose,
    options.currentDecision ?? null,
    options.minimumTargetImprovementRatio ?? 0.15
  );
  const selected = selection.selected;

  return Object.freeze({
    tacticalPurpose: options.purpose,
    target: selected?.target ?? null,
    executionMode: selected?.mode ?? null,
    preparationRequired: options.purpose === "money" && selected !== null && !selected.prepared,
    expectedMoneyPerSecond: selected?.expectedMoneyPerSecond ?? 0,
    expectedXpPerSecond: selected?.expectedXpPerSecond ?? 0,
    ramRequirement: selected?.ramRequirement ?? 0,
    availableRam: options.availableRam,
    candidates: Object.freeze(candidates),
    exclusions: Object.freeze(exclusions.map((entry) => Object.freeze(entry))),
    retainedCurrentTarget: selection.retained,
    improvementRatio: selection.improvementRatio,
    explanation: selected
      ? `${selection.explanation} Target and engine were evaluated together.`
      : "No target and execution mode pair is currently affordable.",
  });
}

function applyTargetHysteresis(
  candidates: readonly TargetExecutionCandidate[],
  purpose: TacticalPurpose,
  currentDecision: TargetExecutionDecision | null,
  minimumImprovementRatio: number
): {
  readonly selected: TargetExecutionCandidate | null;
  readonly retained: boolean;
  readonly improvementRatio: number | null;
  readonly explanation: string;
} {
  const best = candidates[0] ?? null;
  if (!best) {
    return { selected: null, retained: false, improvementRatio: null, explanation: "No valid pair remains." };
  }
  if (!currentDecision?.target || currentDecision.tacticalPurpose !== purpose) {
    return {
      selected: best,
      retained: false,
      improvementRatio: null,
      explanation: `Selected ${best.target} with ${best.mode}.`,
    };
  }

  const current = candidates.find((candidate) => candidate.target === currentDecision.target) ?? null;
  if (!current) {
    return {
      selected: best,
      retained: false,
      improvementRatio: null,
      explanation: `Changed to ${best.target} with ${best.mode}; the previous target is no longer valid.`,
    };
  }
  if (best.target === current.target) {
    return {
      selected: current,
      retained: true,
      improvementRatio: 0,
      explanation: `Retained ${current.target} and resolved ${current.mode} from fresh target state.`,
    };
  }

  const improvementRatio = current.score > 0
    ? (best.score - current.score) / current.score
    : Number.POSITIVE_INFINITY;
  const previousEngineLost = currentDecision.executionMode !== null &&
    modeRank(current.mode) < modeRank(currentDecision.executionMode);
  if (!previousEngineLost && improvementRatio + 1e-9 < Math.max(0, minimumImprovementRatio)) {
    return {
      selected: current,
      retained: true,
      improvementRatio,
      explanation: `Retained ${current.target} with ${current.mode}; best alternative improvement ${(improvementRatio * 100).toFixed(1)}% is below configured threshold ${(minimumImprovementRatio * 100).toFixed(1)}%.`,
    };
  }

  return {
    selected: best,
    retained: false,
    improvementRatio,
    explanation: previousEngineLost
      ? `Changed to ${best.target} with ${best.mode}; the previous execution engine became unavailable.`
      : `Changed to ${best.target} with ${best.mode}; measured improvement ${(improvementRatio * 100).toFixed(1)}% exceeds configured threshold ${(minimumImprovementRatio * 100).toFixed(1)}%.`,
  };
}

function evaluateTarget(
  ns: NS,
  target: string,
  moneyScore: number,
  xpScore: number,
  options: TargetExecutionDecisionOptions,
  moneyThreshold: number,
  securityTolerance: number
): TargetExecutionCandidate | null {
  const maxMoney = ns.getServerMaxMoney(target);
  const currentMoney = ns.getServerMoneyAvailable(target);
  const minSecurity = ns.getServerMinSecurityLevel(target);
  const currentSecurity = ns.getServerSecurityLevel(target);
  const moneyRatio = currentMoney / Math.max(1, maxMoney);
  const securityDelta = Math.max(0, currentSecurity - minSecurity);
  const prepared = moneyRatio >= moneyThreshold && securityDelta <= securityTolerance;
  const hackTimeSeconds = Math.max(0.001, ns.getHackTime(target) / 1000);
  const weakenTimeSeconds = Math.max(0.001, ns.getWeakenTime(target) / 1000);
  const chance = ns.hackAnalyzeChance(target);
  const hackFraction = Math.max(0, ns.hackAnalyze(target));
  const expectedMoneyPerSecond = maxMoney * hackFraction * chance / hackTimeSeconds;
  const expectedXpPerSecond = Math.max(0.001, xpScore) / weakenTimeSeconds;
  const preparationRam = estimatePreparationRam(ns, target, moneyRatio, securityDelta);

  if (options.purpose === "xp") {
    const preparation = getRuntimeCapability(options.capabilities, "target-preparation");
    if (!prepared && preparation?.available && (preparation.measuredRamCost ?? Number.POSITIVE_INFINITY) <= options.availableRam) {
      const preparationPenalty = 1 + preparationRam / Math.max(options.availableRam, 1);
      return candidate(
        target,
        "prepare",
        false,
        preparationRam,
        Math.max(preparation.measuredRamCost ?? 0, Math.min(preparationRam, options.availableRam)),
        0,
        expectedXpPerSecond,
        xpScore / preparationPenalty,
        `XP target needs preparation before stable execution: money ${(moneyRatio * 100).toFixed(1)}%, security +${securityDelta.toFixed(2)}.`
      );
    }

    const normalXp = getRuntimeCapability(options.capabilities, "normal-xp-execution");
    if (normalXp?.available && (normalXp.measuredRamCost ?? Infinity) <= options.availableRam) {
      return candidate(
        target,
        "xp-engine",
        prepared,
        preparationRam,
        normalXp.measuredRamCost ?? 0,
        0,
        expectedXpPerSecond,
        xpScore,
        "Normal XP engine is available and affordable."
      );
    }

    return fallbackCandidate(options, target, prepared, preparationRam, expectedMoneyPerSecond, expectedXpPerSecond, xpScore);
  }

  const preparation = getRuntimeCapability(options.capabilities, "target-preparation");
  if (!prepared && preparation?.available && (preparation.measuredRamCost ?? Number.POSITIVE_INFINITY) <= options.availableRam) {
    const preparationPenalty = 1 + preparationRam / Math.max(options.availableRam, 1);
    return candidate(
      target,
      "prepare",
      false,
      preparationRam,
      Math.max(preparation.measuredRamCost ?? 0, Math.min(preparationRam, options.availableRam)),
      expectedMoneyPerSecond,
      0,
      moneyScore / preparationPenalty,
      `Target needs preparation: money ${(moneyRatio * 100).toFixed(1)}%, security +${securityDelta.toFixed(2)}.`
    );
  }

  if (prepared && batchFits(ns, target, options.availableRam) && getRuntimeCapability(options.capabilities, "atomic-batch-execution")?.available) {
    return candidate(
      target,
      "batch",
      true,
      0,
      estimateBatchRam(ns, target, options.availableRam),
      expectedMoneyPerSecond * 1.25,
      0,
      moneyScore * 1.25,
      "Prepared target and a complete atomic batch fit the current allocation."
    );
  }

  const normalMoney = getRuntimeCapability(options.capabilities, "normal-money-execution");
  if (prepared && normalMoney?.available && (normalMoney.measuredRamCost ?? Infinity) <= options.availableRam) {
    return candidate(
      target,
      "money-engine",
      true,
      0,
      normalMoney.measuredRamCost ?? 0,
      expectedMoneyPerSecond,
      0,
      moneyScore,
      "Prepared target and normal money engine are affordable."
    );
  }

  return fallbackCandidate(options, target, prepared, preparationRam, expectedMoneyPerSecond, expectedXpPerSecond, moneyScore);
}

function fallbackCandidate(
  options: TargetExecutionDecisionOptions,
  target: string,
  prepared: boolean,
  preparationRam: number,
  expectedMoneyPerSecond: number,
  expectedXpPerSecond: number,
  score: number
): TargetExecutionCandidate | null {
  const fallback = getRuntimeCapability(options.capabilities, "distributed-lightweight-execution");
  if (!fallback?.available || (fallback.measuredRamCost ?? Infinity) > options.availableRam) return null;

  return candidate(
    target,
    "lightweight-fallback",
    prepared,
    preparationRam,
    fallback.measuredRamCost ?? 0,
    expectedMoneyPerSecond * 0.2,
    expectedXpPerSecond * 0.2,
    score * 0.2,
    "Richer required engines are unavailable or unaffordable; lightweight fallback is explicit."
  );
}

function estimatePreparationRam(ns: NS, target: string, moneyRatio: number, securityDelta: number): number {
  const weakenRam = ns.getScriptRam("weaken-once.js", "home");
  const growRam = ns.getScriptRam("grow-once.js", "home");
  const weakenThreads = Math.ceil(securityDelta / Math.max(ns.weakenAnalyze(1), 0.0001));
  const growMultiplier = Math.max(1.01, 1 / Math.max(moneyRatio, 0.0001));
  const growThreads = Number.isFinite(growMultiplier)
    ? Math.max(0, Math.ceil(ns.growthAnalyze(target, growMultiplier)))
    : 0;
  return weakenThreads * weakenRam + growThreads * growRam;
}

function estimateBatchRam(ns: NS, target: string, availableRam = Number.POSITIVE_INFINITY): number {
  const threads = calculateBatchThreads(ns, target, { hackMoneyRatio: 0.03 });
  const singleBatchRam = threads.hackThreads * ns.getScriptRam("hack-once.js", "home")
    + threads.growThreads * ns.getScriptRam("grow-once.js", "home")
    + (threads.weaken1Threads + threads.weaken2Threads) * ns.getScriptRam("weaken-once.js", "home");

  if (!Number.isFinite(availableRam)) return singleBatchRam;
  const budgetLimit = Math.floor(availableRam / Math.max(singleBatchRam, 0.0001));
  const safetyLimit = Math.max(1, Math.floor(0.30 / Math.max(threads.hackPercent, 0.0001)));
  return singleBatchRam * Math.max(0, Math.min(budgetLimit, safetyLimit));
}

function batchFits(ns: NS, target: string, availableRam: number): boolean {
  const ram = estimateBatchRam(ns, target, availableRam);
  return ram > 0 && ram <= availableRam;
}

function candidate(
  target: string,
  mode: TacticalExecutionMode,
  prepared: boolean,
  preparationRam: number,
  ramRequirement: number,
  expectedMoneyPerSecond: number,
  expectedXpPerSecond: number,
  score: number,
  explanation: string
): TargetExecutionCandidate {
  return Object.freeze({
    target,
    mode,
    prepared,
    preparationRam,
    ramRequirement,
    expectedMoneyPerSecond,
    expectedXpPerSecond,
    score,
    explanation,
  });
}

function compareCandidates(a: TargetExecutionCandidate, b: TargetExecutionCandidate): number {
  if (b.score !== a.score) return b.score - a.score;
  if (modeRank(b.mode) !== modeRank(a.mode)) return modeRank(b.mode) - modeRank(a.mode);
  return a.target.localeCompare(b.target);
}

function modeRank(mode: TacticalExecutionMode): number {
  if (mode === "batch") return 5;
  if (mode === "money-engine" || mode === "xp-engine") return 4;
  if (mode === "prepare") return 3;
  return 1;
}
