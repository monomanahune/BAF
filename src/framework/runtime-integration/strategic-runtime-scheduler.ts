import type {
  StrategicRuntimeSchedule,
  StrategicRuntimeSchedulingDecision,
  StrategicRuntimeState,
} from "./strategic-runtime-model";
import { strategicRuntimeIssue } from "./strategic-runtime-model";

export class StrategicRuntimeScheduler {
  evaluate(
    schedule: StrategicRuntimeSchedule,
    state: StrategicRuntimeState,
    currentTimestamp: number
  ): StrategicRuntimeSchedulingDecision {
    const errors = validateSchedule(schedule, currentTimestamp);

    if (errors.length > 0) {
      return decision({
        status: "invalid",
        evaluatedAt: currentTimestamp,
        due: false,
        nextEligibleAt: null,
        waitMs: 0,
        retryDelayActive: false,
        explanation: `Strategic runtime schedule is invalid: ${errors[0]?.message ?? "unknown error"}`,
        errors,
      });
    }

    if (!schedule.enabled) {
      return decision({
        status: "disabled",
        evaluatedAt: currentTimestamp,
        due: false,
        nextEligibleAt: null,
        waitMs: Infinity,
        retryDelayActive: false,
        explanation: "Strategic runtime integration is disabled.",
        errors: [],
      });
    }

    if (state.lastAttemptAt === null) {
      const due = schedule.runImmediatelyWhenNoPreviousAttempt;
      return decision({
        status: due ? "due" : "not-due",
        evaluatedAt: currentTimestamp,
        due,
        nextEligibleAt: due ? currentTimestamp : currentTimestamp + schedule.minimumIntervalMs,
        waitMs: due ? 0 : schedule.minimumIntervalMs,
        retryDelayActive: false,
        explanation: due
          ? "No previous strategic runtime attempt exists; first cycle is due immediately."
          : "No previous strategic runtime attempt exists; first cycle waits for the configured interval.",
        errors: [],
      });
    }

    const retryEligibleAt = state.consecutiveFailures > 0
      ? state.lastAttemptAt + schedule.failureRetryDelayMs
      : null;
    const intervalEligibleAt = state.lastSuccessAt !== null
      ? state.lastSuccessAt + schedule.minimumIntervalMs
      : state.lastAttemptAt + schedule.minimumIntervalMs;
    const nextEligibleAt = Math.max(retryEligibleAt ?? 0, intervalEligibleAt);
    const waitMs = Math.max(0, nextEligibleAt - currentTimestamp);

    if (waitMs > 0) {
      return decision({
        status: "not-due",
        evaluatedAt: currentTimestamp,
        due: false,
        nextEligibleAt,
        waitMs,
        retryDelayActive: retryEligibleAt !== null && currentTimestamp < retryEligibleAt,
        explanation: `Strategic runtime cycle is not due for ${waitMs}ms.`,
        errors: [],
      });
    }

    return decision({
      status: "due",
      evaluatedAt: currentTimestamp,
      due: true,
      nextEligibleAt: currentTimestamp,
      waitMs: 0,
      retryDelayActive: false,
      explanation: state.consecutiveFailures > 0
        ? "Strategic runtime retry delay has elapsed; cycle is due."
        : "Strategic runtime minimum interval has elapsed; cycle is due.",
      errors: [],
    });
  }
}

function validateSchedule(
  schedule: StrategicRuntimeSchedule,
  currentTimestamp: number
) {
  const errors = [];

  if (!Number.isFinite(currentTimestamp) || currentTimestamp < 0) {
    errors.push(strategicRuntimeIssue("invalid-current-timestamp", "Current timestamp must be finite and non-negative."));
  }

  for (const [field, value] of [
    ["minimumIntervalMs", schedule.minimumIntervalMs],
    ["failureRetryDelayMs", schedule.failureRetryDelayMs],
    ["maximumInputAgeMs", schedule.maximumInputAgeMs],
    ["maximumReusableResultAgeMs", schedule.maximumReusableResultAgeMs],
  ] as const) {
    if (!Number.isFinite(value) || value < 0) {
      errors.push(strategicRuntimeIssue("invalid-schedule-field", `${field} must be finite and non-negative.`, field));
    }
  }

  return Object.freeze(errors);
}

function decision(input: StrategicRuntimeSchedulingDecision): StrategicRuntimeSchedulingDecision {
  return Object.freeze({
    ...input,
    errors: Object.freeze([...input.errors]),
  });
}
