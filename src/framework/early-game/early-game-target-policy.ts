import type { NS } from "@ns";
import { getTargetScores, type TargetGoal } from "../common/targeting";
import type {
  EarlyGameCapabilityObservation,
  EarlyGameTargetCandidate,
  EarlyGameTargetExclusion,
  EarlyGameTargetResult,
} from "./early-game-runtime-model";

export interface EarlyGameTargetPolicyOptions {
  readonly mode: TargetGoal;
  readonly currentTarget: string | null;
  readonly minimumImprovementRatio: number;
}

export class EarlyGameTargetPolicy {
  constructor(private readonly ns: NS) {}

  select(
    observation: EarlyGameCapabilityObservation,
    options: EarlyGameTargetPolicyOptions
  ): EarlyGameTargetResult {
    const scored = getTargetScores(this.ns);
    const candidates = scored
      .filter((score) => observation.hackableServers.includes(score.server))
      .map((score) => candidate(score.server, options.mode, score.moneyScore, score.xpScore, score.balancedScore))
      .sort(compareCandidates);
    const exclusions = buildExclusions(observation, candidates.map((item) => item.server));
    const best = candidates[0] ?? null;

    if (!best) {
      return freezeResult({
        mode: options.mode,
        currentTarget: options.currentTarget,
        selectedTarget: null,
        bestTarget: null,
        keptCurrentTarget: false,
        improvementRatio: null,
        candidates,
        exclusions,
        warnings: [],
        errors: ["No valid early-game target is available."],
        explanation: "No rooted, hackable, money-bearing target is available.",
      });
    }

    const current = options.currentTarget
      ? candidates.find((item) => item.server === options.currentTarget) ?? null
      : null;
    const improvementRatio = current
      ? calculateImprovementRatio(current.selectedMetric, best.selectedMetric)
      : null;
    const keepCurrent = current !== null &&
      best.server !== current.server &&
      improvementRatio !== null &&
      improvementRatio < options.minimumImprovementRatio;
    const selected = keepCurrent ? current : best;

    return freezeResult({
      mode: options.mode,
      currentTarget: options.currentTarget,
      selectedTarget: selected.server,
      bestTarget: best.server,
      keptCurrentTarget: keepCurrent,
      improvementRatio,
      candidates,
      exclusions,
      warnings: [],
      errors: [],
      explanation: keepCurrent
        ? `Kept current target ${current?.server} because improvement ${improvementRatio?.toFixed(3)} is below threshold ${options.minimumImprovementRatio}.`
        : `Selected ${selected.server} for ${options.mode} mode using explicit ${metricLabel(options.mode)} metric.`,
    });
  }
}

function candidate(
  server: string,
  mode: TargetGoal,
  moneyScore: number,
  xpScore: number,
  balancedScore: number
): EarlyGameTargetCandidate {
  const selectedMetric = mode === "xp"
    ? xpScore
    : mode === "money"
      ? moneyScore
      : balancedScore;

  return Object.freeze({
    server,
    mode,
    moneyScore,
    xpScore,
    balancedScore,
    selectedMetric,
    explanation: `${mode} metric=${selectedMetric}; money=${moneyScore}; xp=${xpScore}; balanced=${balancedScore}.`,
  });
}

function buildExclusions(
  observation: EarlyGameCapabilityObservation,
  candidateServers: readonly string[]
): EarlyGameTargetExclusion[] {
  const candidateSet = new Set(candidateServers);

  return observation.servers
    .filter((server) => server.hostname !== "home" && !candidateSet.has(server.hostname))
    .map((server) => Object.freeze({
      server: server.hostname,
      reason: exclusionReason(server.rooted, server.hackable, server.maxMoney, server.requiredHackingLevel, observation.hackingLevel),
    }))
    .sort((a, b) => a.server.localeCompare(b.server));
}

function exclusionReason(
  rooted: boolean,
  hackable: boolean,
  maxMoney: number,
  requiredHackingLevel: number,
  hackingLevel: number
): string {
  if (!rooted) return "Server is not rooted.";
  if (maxMoney <= 0) return "Server has no money.";
  if (requiredHackingLevel > hackingLevel) return `Requires hacking level ${requiredHackingLevel}; current is ${hackingLevel}.`;
  if (!hackable) return "Server is not compatible with current target policy.";
  return "Excluded by target scoring.";
}

function compareCandidates(a: EarlyGameTargetCandidate, b: EarlyGameTargetCandidate): number {
  if (b.selectedMetric !== a.selectedMetric) return b.selectedMetric - a.selectedMetric;
  if (b.moneyScore !== a.moneyScore) return b.moneyScore - a.moneyScore;
  if (b.xpScore !== a.xpScore) return b.xpScore - a.xpScore;
  return a.server.localeCompare(b.server);
}

function calculateImprovementRatio(current: number, best: number): number {
  if (current <= 0) return best > 0 ? Infinity : 0;
  return Math.max(0, (best - current) / current);
}

function metricLabel(mode: TargetGoal): string {
  if (mode === "xp") return "XP";
  if (mode === "money") return "money";
  return "balanced = 70% money score + 30% XP score";
}

function freezeResult(input: EarlyGameTargetResult): EarlyGameTargetResult {
  return Object.freeze({
    ...input,
    candidates: Object.freeze([...input.candidates]),
    exclusions: Object.freeze([...input.exclusions]),
    warnings: Object.freeze([...input.warnings]),
    errors: Object.freeze([...input.errors]),
  });
}
