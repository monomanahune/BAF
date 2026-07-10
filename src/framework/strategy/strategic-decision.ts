export type StrategicDomain =
  | "infrastructure"
  | "augmentations"
  | "hacknet"
  | "programs"
  | "factions"
  | "bitnode";

export type StrategicDecisionKind =
  | "investment"
  | "progression"
  | "preparation";

export type StrategicDecisionStatus =
  | "candidate"
  | "recommended"
  | "deferred"
  | "rejected";

export type StrategicClass =
  | "required"
  | "progression"
  | "investment"
  | "optimization"
  | "optional";

export type StrategicGoal =
  | "complete-bitnode"
  | "reach-world-daemon"
  | "maximize-augmentations"
  | "build-compute-capacity"
  | (string & {});

export type StrategicObjective =
  | "increase-hacking-level"
  | "acquire-faction-invitation"
  | "increase-faction-reputation"
  | "acquire-augmentations"
  | "prepare-augmentation-reset"
  | "reach-world-daemon"
  | "destroy-world-daemon"
  | "complete-bitnode"
  | "increase-compute-capacity"
  | "increase-money-income"
  | (string & {});

export type StrategicEtaConfidence =
  | "observed"
  | "estimated"
  | "inferred"
  | "unknown";

export interface StrategicEtaImpact {
  objective: StrategicObjective;
  baselineEtaSeconds?: number;
  projectedEtaSeconds?: number;
  reductionSeconds?: number;
  confidence: StrategicEtaConfidence;
  explanation: string;
}

export type StrategicEfficiencyMetricType =
  | "ram-gain-per-money"
  | "money-gain-per-money"
  | "reputation-gain-per-money"
  | "xp-gain-per-money"
  | "time-saved-per-money"
  | (string & {});

export interface StrategicEfficiencyMetric {
  type: StrategicEfficiencyMetricType;
  value: number;
  unit: string;
  horizonSeconds: number;
  explanation: string;
}

export interface StrategicImpact {
  ramGain?: number;
  moneyGain?: number;
  hackingXpGain?: number;
  reputationGain?: number;
  timeSavedSeconds?: number;
  completionProgress?: number;
}

export interface StrategicEvaluationContext {
  readonly availableMoney: number;
  readonly financialReserve: number;
  readonly horizonSeconds: number;
  readonly tacticalPhase?: string;
  readonly strategicGoal?: StrategicGoal;
  readonly activeObjective?: StrategicObjective;
}

export interface StrategicOpportunity {
  id: string;
  domain: StrategicDomain;
  title: string;
  cost: number;
  expectedValue: number;
  horizonSeconds: number;
  impact: StrategicImpact;
  reason: string;
  strategicClass?: StrategicClass;
  objectives?: StrategicObjective[];
  etaImpact?: StrategicEtaImpact;
  efficiencyMetrics?: StrategicEfficiencyMetric[];
}

export interface StrategicDecision {
  id: string;
  cycleId: string;
  kind: StrategicDecisionKind;
  domain: StrategicDomain;
  opportunityId: string;
  sourceOpportunity: StrategicOpportunity;
  status: StrategicDecisionStatus;
  priority: number;
  cost: number;
  expectedValue: number;
  roi: number;
  reserveRequired: number;
  impact: StrategicImpact;
  reason: string;
  originalReason: string;
}

export interface StrategicDecisionInput {
  id: string;
  cycleId?: string;
  kind: StrategicDecisionKind;
  opportunity: StrategicOpportunity;
  status?: StrategicDecisionStatus;
  priority?: number;
  reserveRequired?: number;
  reason?: string;
}

export function createStrategicDecision(input: StrategicDecisionInput): StrategicDecision {
  return {
    id: input.id,
    cycleId: input.cycleId ?? "manual",
    kind: input.kind,
    domain: input.opportunity.domain,
    opportunityId: input.opportunity.id,
    sourceOpportunity: input.opportunity,
    status: input.status ?? "candidate",
    priority: input.priority ?? 0,
    cost: input.opportunity.cost,
    expectedValue: input.opportunity.expectedValue,
    roi: calculateStrategicRoi(input.opportunity.expectedValue, input.opportunity.cost),
    reserveRequired: input.reserveRequired ?? 0,
    impact: input.opportunity.impact,
    reason: input.reason ?? input.opportunity.reason,
    originalReason: input.opportunity.reason,
  };
}

export function calculateStrategicRoi(expectedValue: number, cost: number): number {
  if (cost <= 0) {
    return expectedValue > 0 ? Infinity : 0;
  }

  return expectedValue / cost;
}

export function isStrategicOpportunityAffordable(
  opportunity: StrategicOpportunity,
  context: StrategicEvaluationContext
): boolean {
  return context.availableMoney - opportunity.cost >= context.financialReserve;
}

export function compareStrategicDecisions(
  a: StrategicDecision,
  b: StrategicDecision
): number {
  if (b.priority !== a.priority) {
    return b.priority - a.priority;
  }

  if (b.roi !== a.roi) {
    return b.roi - a.roi;
  }

  if (b.expectedValue !== a.expectedValue) {
    return b.expectedValue - a.expectedValue;
  }

  if (a.cost !== b.cost) {
    return a.cost - b.cost;
  }

  return a.id.localeCompare(b.id);
}
