import type {
  StrategicDecision,
  StrategicEvaluationContext,
  StrategicGoal,
  StrategicObjective,
} from "./strategic-decision";
import type { StrategicDecisionCycleResult } from "./strategic-evaluator";

export type StrategicExecutionReadinessConditionStatus =
  | "satisfied"
  | "waiting"
  | "blocked"
  | "unknown";

export type StrategicExecutionReadinessResultStatus =
  | "ready"
  | "waiting"
  | "blocked"
  | "stale"
  | "invalid";

export interface StrategicExecutionReadinessCondition {
  readonly id: string;
  readonly kind: string;
  readonly status: StrategicExecutionReadinessConditionStatus;
  readonly source: string;
  readonly evidence?: string | number | boolean;
  readonly explanation: string;
}

export interface StrategicExecutionReadinessSnapshot {
  readonly observedAt: number;
  readonly decisionId: string;
  readonly decisionSelectedAt?: number;
  readonly strategicGoal?: StrategicGoal;
  readonly activeObjective?: StrategicObjective;
  readonly availableMoney: number;
  readonly financialReserve: number;
  readonly tacticalPhase?: string;
  readonly conditions: readonly StrategicExecutionReadinessCondition[];
  readonly warnings?: readonly string[];
}

export interface StrategicExecutionReadinessOptions {
  readonly maxDecisionAgeMs?: number;
  readonly evaluatedAt?: number;
}

export interface StrategicExecutionReadinessValidationError {
  readonly field: string;
  readonly message: string;
}

export interface StrategicExecutionReadinessResult {
  readonly status: StrategicExecutionReadinessResultStatus;
  readonly decisionId: string | null;
  readonly evaluatedAt: number;
  readonly decisionAgeMs: number | null;
  readonly spendableBudget: number;
  readonly requiredCost: number | null;
  readonly satisfiedConditions: readonly StrategicExecutionReadinessCondition[];
  readonly waitingConditions: readonly StrategicExecutionReadinessCondition[];
  readonly blockedConditions: readonly StrategicExecutionReadinessCondition[];
  readonly unknownConditions: readonly StrategicExecutionReadinessCondition[];
  readonly validationErrors: readonly StrategicExecutionReadinessValidationError[];
  readonly warnings: readonly string[];
  readonly explanation: string;
}

export class StrategicExecutionReadinessEvaluator<
  TContext extends StrategicEvaluationContext = StrategicEvaluationContext
> {
  evaluate(
    cycleResult: StrategicDecisionCycleResult<TContext>,
    snapshot: Readonly<StrategicExecutionReadinessSnapshot>,
    options: StrategicExecutionReadinessOptions = {}
  ): StrategicExecutionReadinessResult {
    const evaluatedAt = options.evaluatedAt ?? snapshot.observedAt;
    const spendableBudget = Math.max(0, snapshot.availableMoney - snapshot.financialReserve);
    const selectedDecision = cycleResult.selectedDecision;
    const validationErrors = validateStructure(cycleResult, snapshot, selectedDecision);
    const requiredCost = selectedDecision?.cost ?? null;
    const decisionAgeMs = selectedDecision && snapshot.decisionSelectedAt !== undefined
      ? Math.max(0, snapshot.observedAt - snapshot.decisionSelectedAt)
      : null;

    if (
      selectedDecision &&
      options.maxDecisionAgeMs !== undefined &&
      snapshot.decisionSelectedAt === undefined
    ) {
      validationErrors.push({
        field: "decisionSelectedAt",
        message: "Decision selected timestamp is required when max decision age is configured.",
      });
    }

    const groupedConditions = groupConditions(snapshot.conditions);

    if (validationErrors.length > 0) {
      return createResult({
        status: "invalid",
        decisionId: selectedDecision?.id ?? snapshot.decisionId ?? null,
        evaluatedAt,
        decisionAgeMs,
        spendableBudget,
        requiredCost,
        groupedConditions,
        validationErrors,
        warnings: snapshot.warnings ?? [],
        explanation: `Readiness is invalid: ${validationErrors.map((error) => error.message).join(" ")}`,
      });
    }

    if (
      options.maxDecisionAgeMs !== undefined &&
      decisionAgeMs !== null &&
      decisionAgeMs > options.maxDecisionAgeMs
    ) {
      return createResult({
        status: "stale",
        decisionId: selectedDecision?.id ?? snapshot.decisionId,
        evaluatedAt,
        decisionAgeMs,
        spendableBudget,
        requiredCost,
        groupedConditions,
        validationErrors: [],
        warnings: snapshot.warnings ?? [],
        explanation: `Decision is stale: age ${decisionAgeMs}ms exceeds ${options.maxDecisionAgeMs}ms.`,
      });
    }

    if (selectedDecision && selectedDecision.cost > spendableBudget) {
      return createResult({
        status: "blocked",
        decisionId: selectedDecision.id,
        evaluatedAt,
        decisionAgeMs,
        spendableBudget,
        requiredCost,
        groupedConditions,
        validationErrors: [],
        warnings: snapshot.warnings ?? [],
        explanation: `Decision cost ${selectedDecision.cost} exceeds spendable budget ${spendableBudget}.`,
      });
    }

    if (groupedConditions.blocked.length > 0 || groupedConditions.unknown.length > 0) {
      return createResult({
        status: "blocked",
        decisionId: selectedDecision?.id ?? snapshot.decisionId,
        evaluatedAt,
        decisionAgeMs,
        spendableBudget,
        requiredCost,
        groupedConditions,
        validationErrors: [],
        warnings: snapshot.warnings ?? [],
        explanation: createConditionExplanation(groupedConditions),
      });
    }

    if (groupedConditions.waiting.length > 0) {
      return createResult({
        status: "waiting",
        decisionId: selectedDecision?.id ?? snapshot.decisionId,
        evaluatedAt,
        decisionAgeMs,
        spendableBudget,
        requiredCost,
        groupedConditions,
        validationErrors: [],
        warnings: snapshot.warnings ?? [],
        explanation: createConditionExplanation(groupedConditions),
      });
    }

    return createResult({
      status: "ready",
      decisionId: selectedDecision?.id ?? snapshot.decisionId,
      evaluatedAt,
      decisionAgeMs,
      spendableBudget,
      requiredCost,
      groupedConditions,
      validationErrors: [],
      warnings: snapshot.warnings ?? [],
      explanation: "Selected strategic decision is ready according to explicit readiness checks.",
    });
  }
}

interface GroupedConditions {
  readonly satisfied: readonly StrategicExecutionReadinessCondition[];
  readonly waiting: readonly StrategicExecutionReadinessCondition[];
  readonly blocked: readonly StrategicExecutionReadinessCondition[];
  readonly unknown: readonly StrategicExecutionReadinessCondition[];
}

interface ResultInput {
  readonly status: StrategicExecutionReadinessResultStatus;
  readonly decisionId: string | null;
  readonly evaluatedAt: number;
  readonly decisionAgeMs: number | null;
  readonly spendableBudget: number;
  readonly requiredCost: number | null;
  readonly groupedConditions: GroupedConditions;
  readonly validationErrors: readonly StrategicExecutionReadinessValidationError[];
  readonly warnings: readonly string[];
  readonly explanation: string;
}

function validateStructure<TContext extends StrategicEvaluationContext>(
  cycleResult: StrategicDecisionCycleResult<TContext>,
  snapshot: Readonly<StrategicExecutionReadinessSnapshot>,
  selectedDecision: StrategicDecision | null
): StrategicExecutionReadinessValidationError[] {
  const errors: StrategicExecutionReadinessValidationError[] = [];

  if (cycleResult.status !== "selected") {
    errors.push({
      field: "cycle.status",
      message: `Decision cycle status must be selected, got ${cycleResult.status}.`,
    });
  }

  if (!selectedDecision) {
    errors.push({
      field: "selectedDecision",
      message: "Decision cycle does not contain a selected decision.",
    });
    return errors;
  }

  if (!selectedDecision.sourceOpportunity) {
    errors.push({
      field: "selectedDecision.sourceOpportunity",
      message: "Selected decision has no source opportunity.",
    });
  } else {
    if (!selectedDecision.sourceOpportunity.id) {
      errors.push({
        field: "selectedDecision.sourceOpportunity.id",
        message: "Source opportunity id is missing.",
      });
    }

    if (selectedDecision.opportunityId !== selectedDecision.sourceOpportunity.id) {
      errors.push({
        field: "selectedDecision.opportunityId",
        message: "Decision opportunity id does not match source opportunity id.",
      });
    }

    if (selectedDecision.domain !== selectedDecision.sourceOpportunity.domain) {
      errors.push({
        field: "selectedDecision.domain",
        message: "Decision domain does not match source opportunity domain.",
      });
    }

    if (selectedDecision.cost !== selectedDecision.sourceOpportunity.cost) {
      errors.push({
        field: "selectedDecision.cost",
        message: "Decision cost does not match source opportunity cost.",
      });
    }
  }

  if (snapshot.decisionId !== selectedDecision.id) {
    errors.push({
      field: "snapshot.decisionId",
      message: "Snapshot decision id does not match selected decision id.",
    });
  }

  if (snapshot.strategicGoal !== cycleResult.context.strategicGoal) {
    errors.push({
      field: "snapshot.strategicGoal",
      message: "Snapshot strategic goal does not match decision context strategic goal.",
    });
  }

  if (snapshot.activeObjective !== cycleResult.context.activeObjective) {
    errors.push({
      field: "snapshot.activeObjective",
      message: "Snapshot active objective does not match decision context active objective.",
    });
  }

  return errors;
}

function groupConditions(
  conditions: readonly StrategicExecutionReadinessCondition[]
): GroupedConditions {
  return Object.freeze({
    satisfied: freezeConditions(conditions.filter((condition) => condition.status === "satisfied")),
    waiting: freezeConditions(conditions.filter((condition) => condition.status === "waiting")),
    blocked: freezeConditions(conditions.filter((condition) => condition.status === "blocked")),
    unknown: freezeConditions(conditions.filter((condition) => condition.status === "unknown")),
  });
}

function createResult(input: ResultInput): StrategicExecutionReadinessResult {
  return Object.freeze({
    status: input.status,
    decisionId: input.decisionId,
    evaluatedAt: input.evaluatedAt,
    decisionAgeMs: input.decisionAgeMs,
    spendableBudget: input.spendableBudget,
    requiredCost: input.requiredCost,
    satisfiedConditions: input.groupedConditions.satisfied,
    waitingConditions: input.groupedConditions.waiting,
    blockedConditions: input.groupedConditions.blocked,
    unknownConditions: input.groupedConditions.unknown,
    validationErrors: Object.freeze([...input.validationErrors]),
    warnings: Object.freeze([...input.warnings]),
    explanation: input.explanation,
  });
}

function freezeConditions(
  conditions: readonly StrategicExecutionReadinessCondition[]
): readonly StrategicExecutionReadinessCondition[] {
  return Object.freeze([...conditions]);
}

function createConditionExplanation(groupedConditions: GroupedConditions): string {
  if (groupedConditions.blocked.length > 0) {
    return `Readiness is blocked by ${groupedConditions.blocked.length} explicit condition(s).`;
  }

  if (groupedConditions.unknown.length > 0) {
    return `Readiness is blocked by ${groupedConditions.unknown.length} unknown condition(s).`;
  }

  if (groupedConditions.waiting.length > 0) {
    return `Readiness is waiting on ${groupedConditions.waiting.length} condition(s).`;
  }

  return "All explicit readiness conditions are satisfied.";
}
