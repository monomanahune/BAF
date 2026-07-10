import type { NS } from "@ns";
import type {
  InfrastructureUpgradeOption,
  InfrastructureUpgradeType,
} from "./infrastructure-upgrade-analyzer";

export type PurchasedServerPlanStepType = "buy" | "replace";

export interface PurchasedServerPlanStep {
  type: PurchasedServerPlanStepType;
  host: string | null;
  targetRam: number;
  cost: number;
  ramGain: number;
  reason: string;
}

export interface PurchasedServerPlan {
  budget: number;
  spendableBudget: number;
  reserve: number;
  totalCost: number;
  currentPurchasedRam: number;
  projectedPurchasedRam: number;
  netRamGain: number;
  totalRamGain: number;
  efficiency: number;
  remainingBudget: number;
  slotsUsedBefore: number;
  slotsUsedAfter: number;
  steps: PurchasedServerPlanStep[];
  reason: string;
}

export interface PurchasedServerPlannerInput {
  budget: number;
  reserve?: number;
  recommendations: InfrastructureUpgradeOption[];
}

interface InvestmentGroup {
  candidates: PurchasedServerPlanStep[];
}

interface PlanState {
  cost: number;
  ramGain: number;
  steps: PurchasedServerPlanStep[];
}

export function planPurchasedServers(
  ns: NS,
  input: PurchasedServerPlannerInput
): PurchasedServerPlan {
  const budget = Math.max(0, input.budget);
  const reserve = Math.max(0, input.reserve ?? 0);
  const spendableBudget = Math.max(0, budget - reserve);
  const purchasedServers = ns.cloud.getServerNames().sort((a, b) => a.localeCompare(b));
  const currentPurchasedRam = sumPurchasedRam(ns, purchasedServers);
  const groups = buildInvestmentGroups(ns, spendableBudget, input.recommendations, purchasedServers);
  const best = selectBestPlan(groups, spendableBudget);
  const steps = sortPlanSteps(best.steps);
  const netRamGain = best.ramGain;
  const totalCost = best.cost;
  const buyCount = steps.filter((step) => step.type === "buy").length;

  return {
    budget,
    spendableBudget,
    reserve,
    totalCost,
    currentPurchasedRam,
    projectedPurchasedRam: currentPurchasedRam + netRamGain,
    netRamGain,
    totalRamGain: netRamGain,
    efficiency: calculateEfficiency(netRamGain, totalCost),
    remainingBudget: budget - totalCost,
    slotsUsedBefore: purchasedServers.length,
    slotsUsedAfter: purchasedServers.length + buyCount,
    steps,
    reason: steps.length === 0
      ? "No purchased server investment fits the current budget."
      : `Selected ${steps.length} purchased server action(s) for the largest RAM gain within budget.`,
  };
}

function buildInvestmentGroups(
  ns: NS,
  budget: number,
  recommendations: InfrastructureUpgradeOption[],
  purchasedServers: string[]
): InvestmentGroup[] {
  const serverLimit = ns.cloud.getServerLimit();
  const maxRam = ns.cloud.getRamLimit();
  const groups: InvestmentGroup[] = [];

  if (hasRecommendation(recommendations, "purchased-server")) {
    const availableSlots = Math.max(0, serverLimit - purchasedServers.length);

    for (let slot = 0; slot < availableSlots; slot++) {
      groups.push({
        candidates: buildPurchaseCandidates(ns, budget, maxRam, slot + 1),
      });
    }
  }

  if (hasRecommendation(recommendations, "purchased-server-replacement")) {
    for (const server of purchasedServers) {
      groups.push({
        candidates: buildReplacementCandidates(ns, budget, maxRam, server),
      });
    }
  }

  return groups.filter((group) => group.candidates.length > 0);
}

function buildPurchaseCandidates(
  ns: NS,
  budget: number,
  maxRam: number,
  slot: number
): PurchasedServerPlanStep[] {
  const candidates: PurchasedServerPlanStep[] = [];

  for (const ram of getRamPowers(maxRam)) {
    const cost = ns.cloud.getServerCost(ram);

    if (!isUsableCost(cost, budget)) {
      continue;
    }

    candidates.push({
      type: "buy",
      host: null,
      targetRam: ram,
      cost,
      ramGain: ram,
      reason: `Buy purchased server #${slot} with ${formatRam(ram)} RAM.`,
    });
  }

  return candidates;
}

function buildReplacementCandidates(
  ns: NS,
  budget: number,
  maxRam: number,
  server: string
): PurchasedServerPlanStep[] {
  const currentRam = ns.getServerMaxRam(server);
  const candidates: PurchasedServerPlanStep[] = [];

  for (const ram of getRamPowers(maxRam)) {
    if (ram <= currentRam) {
      continue;
    }

    const cost = ns.cloud.getServerUpgradeCost(server, ram);

    if (!isUsableCost(cost, budget)) {
      continue;
    }

    candidates.push({
      type: "replace",
      host: server,
      targetRam: ram,
      cost,
      ramGain: ram - currentRam,
      reason: `Upgrade ${server} from ${formatRam(currentRam)} to ${formatRam(ram)}.`,
    });
  }

  return candidates;
}

function selectBestPlan(groups: InvestmentGroup[], budget: number): PlanState {
  let states: PlanState[] = [{ cost: 0, ramGain: 0, steps: [] }];

  for (const group of groups) {
    const nextStates: PlanState[] = [];

    for (const state of states) {
      nextStates.push(state);

      for (const candidate of group.candidates) {
        const cost = state.cost + candidate.cost;

        if (cost > budget) {
          continue;
        }

        nextStates.push({
          cost,
          ramGain: state.ramGain + candidate.ramGain,
          steps: [...state.steps, candidate],
        });
      }
    }

    states = pruneDominatedStates(nextStates);
  }

  return states.sort(comparePlanStates)[0] ?? { cost: 0, ramGain: 0, steps: [] };
}

function pruneDominatedStates(states: PlanState[]): PlanState[] {
  const cheapestByGain = new Map<number, PlanState>();

  for (const state of states) {
    const existing = cheapestByGain.get(state.ramGain);

    if (!existing || comparePlanStates(state, existing) < 0) {
      cheapestByGain.set(state.ramGain, state);
    }
  }

  const sorted = [...cheapestByGain.values()].sort((a, b) => b.ramGain - a.ramGain);
  const pruned: PlanState[] = [];
  let bestCostSeen = Infinity;

  for (const state of sorted) {
    if (state.cost < bestCostSeen) {
      pruned.push(state);
      bestCostSeen = state.cost;
    }
  }

  return pruned;
}

function hasRecommendation(
  recommendations: InfrastructureUpgradeOption[],
  type: InfrastructureUpgradeType
): boolean {
  return recommendations.some((recommendation) => recommendation.type === type);
}

function getRamPowers(maxRam: number): number[] {
  const values: number[] = [];
  let ram = 2;

  while (ram <= maxRam) {
    values.push(ram);
    ram *= 2;
  }

  return values;
}

function isUsableCost(cost: number, budget: number): boolean {
  return Number.isFinite(cost) && cost > 0 && cost <= budget;
}

function comparePlanStates(a: PlanState, b: PlanState): number {
  if (b.ramGain !== a.ramGain) {
    return b.ramGain - a.ramGain;
  }

  if (a.cost !== b.cost) {
    return a.cost - b.cost;
  }

  if (a.steps.length !== b.steps.length) {
    return a.steps.length - b.steps.length;
  }

  return getStepSignature(a.steps).localeCompare(getStepSignature(b.steps));
}

function sortPlanSteps(steps: PurchasedServerPlanStep[]): PurchasedServerPlanStep[] {
  return [...steps].sort((a, b) => {
    if (b.targetRam !== a.targetRam) {
      return b.targetRam - a.targetRam;
    }

    const hostCompare = (a.host ?? "").localeCompare(b.host ?? "");

    if (hostCompare !== 0) {
      return hostCompare;
    }

    return a.type.localeCompare(b.type);
  });
}

function getStepSignature(steps: PurchasedServerPlanStep[]): string {
  return sortPlanSteps(steps)
    .map((step) => `${step.targetRam}:${step.host ?? ""}:${step.type}:${step.cost}`)
    .join("|");
}

function sumPurchasedRam(ns: NS, servers: string[]): number {
  return servers.reduce((total, server) => total + ns.getServerMaxRam(server), 0);
}

function calculateEfficiency(ramGain: number, cost: number): number {
  if (cost <= 0) {
    return 0;
  }

  return ramGain / cost;
}

function formatRam(ram: number): string {
  if (ram >= 1024) {
    return `${(ram / 1024).toFixed(1)}TB`;
  }

  return `${ram.toFixed(1)}GB`;
}
