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

export interface StrategicImpact {
  ramGain?: number;
  moneyGain?: number;
  hackingXpGain?: number;
  reputationGain?: number;
  timeSavedSeconds?: number;
  completionProgress?: number;
}

export interface StrategicEvaluationContext {
  availableMoney: number;
  financialReserve: number;
  horizonSeconds: number;
  tacticalPhase?: string;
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
