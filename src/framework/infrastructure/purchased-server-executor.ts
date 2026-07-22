import type { NS } from "@ns";
import type {
  PurchasedServerPlan,
  PurchasedServerPlanStep,
} from "./purchased-server-planner";

export type PurchasedServerExecutionStatus =
  | "completed"
  | "partially-completed"
  | "failed"
  | "dry-run";

export type PurchasedServerActionStatus = "success" | "failed" | "skipped";

export interface PurchasedServerExecutionOptions {
  dryRun: boolean;
  hostnamePrefix: string;
  abortOnFirstFailure: boolean;
  reserve: number;
}

export interface PurchasedServerActionResult {
  index: number;
  status: PurchasedServerActionStatus;
  requested: PurchasedServerPlanStep;
  targetHostname: string;
  actualCost: number;
  actualRamGain: number;
  error: string | null;
}

export interface PurchasedServerExecutionResult {
  status: PurchasedServerExecutionStatus;
  actionsRequested: number;
  actionsSucceeded: number;
  actionsFailed: number;
  actionsSkipped: number;
  amountSpent: number;
  ramGained: number;
  createdServers: string[];
  replacedServers: string[];
  errors: string[];
  actionResults: PurchasedServerActionResult[];
}

interface ResolvedExecutionAction {
  index: number;
  step: PurchasedServerPlanStep;
  targetHostname: string;
  requiredCost: number;
}

export function executePurchasedServerPlan(
  ns: NS,
  plan: PurchasedServerPlan,
  options: PurchasedServerExecutionOptions
): PurchasedServerExecutionResult {
  const resolvedActions = resolveExecutionActions(ns, plan, options);
  const validationErrors = validateExecution(ns, plan, options, resolvedActions);

  if (validationErrors.length > 0) {
    return createValidationFailure(plan, resolvedActions, validationErrors);
  }

  if (options.dryRun) {
    return createDryRunResult(plan, resolvedActions);
  }

  return executeActions(ns, plan, options, resolvedActions);
}

function executeActions(
  ns: NS,
  plan: PurchasedServerPlan,
  options: PurchasedServerExecutionOptions,
  actions: ResolvedExecutionAction[]
): PurchasedServerExecutionResult {
  const result = createEmptyResult(plan);

  for (const action of actions) {
    const actionResult = action.step.type === "buy"
      ? executeBuy(ns, options, action)
      : executeReplace(ns, options, action);

    result.actionResults.push(actionResult);

    if (actionResult.status === "success") {
      result.actionsSucceeded++;
      result.amountSpent += actionResult.actualCost;
      result.ramGained += actionResult.actualRamGain;

      if (action.step.type === "buy") {
        result.createdServers.push(actionResult.targetHostname);
      } else if (action.step.host) {
        result.replacedServers.push(action.step.host);
      }
    } else {
      result.actionsFailed++;
      result.errors.push(actionResult.error ?? "Unknown execution failure.");

      if (options.abortOnFirstFailure) {
        result.actionsSkipped += actions.length - action.index - 1;
        result.actionResults.push(...createSkippedResults(actions.slice(action.index + 1)));
        break;
      }
    }
  }

  result.status = determineStatus(result);
  return result;
}

function executeBuy(
  ns: NS,
  options: PurchasedServerExecutionOptions,
  action: ResolvedExecutionAction
): PurchasedServerActionResult {
  const beforeMoney = ns.getServerMoneyAvailable("home");

  if (!canAfford(ns, action.requiredCost, options.reserve)) {
    return createActionFailure(action, "Budget or reserve no longer available.");
  }

  const hostname = ns.cloud.purchaseServer(action.targetHostname, action.step.targetRam);

  if (hostname !== action.targetHostname) {
    return createActionFailure(
      action,
      `Expected purchased hostname ${action.targetHostname}, got ${hostname || "none"}.`
    );
  }

  if (!ns.serverExists(hostname) || ns.getServerMaxRam(hostname) !== action.step.targetRam) {
    return createActionFailure(action, `Purchased server ${hostname} failed verification.`);
  }

  const spent = calculateSpent(beforeMoney, ns.getServerMoneyAvailable("home"), action.requiredCost);

  return {
    index: action.index,
    status: "success",
    requested: action.step,
    targetHostname: hostname,
    actualCost: spent,
    actualRamGain: action.step.targetRam,
    error: null,
  };
}

function executeReplace(
  ns: NS,
  options: PurchasedServerExecutionOptions,
  action: ResolvedExecutionAction
): PurchasedServerActionResult {
  if (!action.step.host) {
    return createActionFailure(action, "Replacement action has no source hostname.");
  }

  const source = action.step.host;
  const currentRam = ns.getServerMaxRam(source);

  if (action.step.targetRam <= currentRam) {
    return createActionFailure(action, "Replacement would not increase RAM.");
  }

  if (!canAfford(ns, action.requiredCost, options.reserve)) {
    return createActionFailure(action, "Replacement upgrade is not financially possible.");
  }

  ns.killall(source, false);

  const beforeMoney = ns.getServerMoneyAvailable("home");

  if (!ns.cloud.upgradeServer(source, action.step.targetRam)) {
    return createActionFailure(action, `Could not upgrade ${source} to ${action.step.targetRam}GB.`);
  }

  if (!ns.serverExists(source) || ns.getServerMaxRam(source) !== action.step.targetRam) {
    return createActionFailure(action, `Upgraded server ${source} failed verification.`);
  }

  const spent = calculateSpent(beforeMoney, ns.getServerMoneyAvailable("home"), action.requiredCost);

  return {
    index: action.index,
    status: "success",
    requested: action.step,
    targetHostname: source,
    actualCost: spent,
    actualRamGain: action.step.targetRam - currentRam,
    error: null,
  };
}

function validateExecution(
  ns: NS,
  plan: PurchasedServerPlan,
  options: PurchasedServerExecutionOptions,
  actions: ResolvedExecutionAction[]
): string[] {
  const errors: string[] = [];
  const money = ns.getServerMoneyAvailable("home");
  const totalRequiredCost = actions.reduce((total, action) => total + action.requiredCost, 0);
  const purchasedServers = ns.cloud.getServerNames();
  const purchasedSet = new Set(purchasedServers);
  const targets = new Set<string>();
  const replacedHosts = new Set(
    actions
      .filter((action) => action.step.type === "replace" && action.step.host)
      .map((action) => action.step.host as string)
  );

  if (money < totalRequiredCost) {
    errors.push(`Budget unavailable: need ${totalRequiredCost}, have ${money}.`);
  }

  if (money - totalRequiredCost < options.reserve) {
    errors.push(`Reserve would be violated: reserve=${options.reserve}.`);
  }

  const buyCount = actions.filter((action) => action.step.type === "buy").length;

  if (purchasedServers.length + buyCount > ns.cloud.getServerLimit()) {
    errors.push("Purchased server limit would be exceeded.");
  }

  if (plan.totalCost > 0 && totalRequiredCost > money - options.reserve) {
    errors.push("Plan can no longer be executed within available spendable money.");
  }

  for (const action of actions) {
    validateAction(ns, action, purchasedSet, replacedHosts, targets, errors);
  }

  return errors;
}

function validateAction(
  ns: NS,
  action: ResolvedExecutionAction,
  purchasedSet: Set<string>,
  replacedHosts: Set<string>,
  targets: Set<string>,
  errors: string[]
): void {
  const maxRam = ns.cloud.getRamLimit();

  if (!isPowerOfTwo(action.step.targetRam) || action.step.targetRam < 2 || action.step.targetRam > maxRam) {
    errors.push(`Invalid target RAM for action ${action.index + 1}: ${action.step.targetRam}.`);
  }

  if (!Number.isFinite(action.requiredCost) || action.requiredCost <= 0) {
    errors.push(`Invalid required cost for action ${action.index + 1}.`);
  }

  if (action.requiredCost !== action.step.cost) {
    errors.push(
      `Purchase cost changed for action ${action.index + 1}: planned=${action.step.cost}, current=${action.requiredCost}.`
    );
  }

  if (targets.has(action.targetHostname)) {
    errors.push(`Duplicate target hostname: ${action.targetHostname}.`);
  }

  targets.add(action.targetHostname);

  if (action.step.type === "buy" && ns.serverExists(action.targetHostname)) {
    errors.push(`Target hostname already exists: ${action.targetHostname}.`);
  }

  if (action.step.type === "replace") {
    if (!action.step.host || !purchasedSet.has(action.step.host)) {
      errors.push(`Replacement source missing: ${action.step.host ?? "none"}.`);
      return;
    }

    const currentRam = ns.getServerMaxRam(action.step.host);

    if (action.step.targetRam - currentRam <= 0) {
      errors.push(`Replacement has no positive gain: ${action.step.host}.`);
    }

    if (
      ns.serverExists(action.targetHostname) &&
      action.targetHostname !== action.step.host &&
      !replacedHosts.has(action.targetHostname)
    ) {
      errors.push(`Replacement target hostname already exists: ${action.targetHostname}.`);
    }
  }
}

function resolveExecutionActions(
  ns: NS,
  plan: PurchasedServerPlan,
  options: PurchasedServerExecutionOptions
): ResolvedExecutionAction[] {
  return plan.steps.map((step, index) => ({
    index,
    step,
    targetHostname: getTargetHostname(step, index, options.hostnamePrefix),
    requiredCost: getRequiredCost(ns, step),
  }));
}

function getRequiredCost(ns: NS, step: PurchasedServerPlanStep): number {
  if (step.type === "replace" && step.host) {
    return ns.cloud.getServerUpgradeCost(step.host, step.targetRam);
  }

  return ns.cloud.getServerCost(step.targetRam);
}

function getTargetHostname(
  step: PurchasedServerPlanStep,
  index: number,
  prefix: string
): string {
  if (step.type === "replace" && step.host) {
    return step.host;
  }

  return `${prefix}-${String(index + 1).padStart(2, "0")}`;
}

function createDryRunResult(
  plan: PurchasedServerPlan,
  actions: ResolvedExecutionAction[]
): PurchasedServerExecutionResult {
  return {
    ...createEmptyResult(plan),
    status: "dry-run",
    actionsSkipped: actions.length,
    actionResults: actions.map((action) => ({
      index: action.index,
      status: "skipped",
      requested: action.step,
      targetHostname: action.targetHostname,
      actualCost: 0,
      actualRamGain: 0,
      error: "Dry-run mode.",
    })),
  };
}

function createValidationFailure(
  plan: PurchasedServerPlan,
  actions: ResolvedExecutionAction[],
  errors: string[]
): PurchasedServerExecutionResult {
  return {
    ...createEmptyResult(plan),
    status: "failed",
    actionsFailed: actions.length,
    errors,
    actionResults: actions.map((action) => ({
      index: action.index,
      status: "failed",
      requested: action.step,
      targetHostname: action.targetHostname,
      actualCost: 0,
      actualRamGain: 0,
      error: "Pre-execution validation failed.",
    })),
  };
}

function createSkippedResults(actions: ResolvedExecutionAction[]): PurchasedServerActionResult[] {
  return actions.map((action) => ({
    index: action.index,
    status: "skipped",
    requested: action.step,
    targetHostname: action.targetHostname,
    actualCost: 0,
    actualRamGain: 0,
    error: "Skipped after previous failure.",
  }));
}

function createActionFailure(
  action: ResolvedExecutionAction,
  error: string
): PurchasedServerActionResult {
  return {
    index: action.index,
    status: "failed",
    requested: action.step,
    targetHostname: action.targetHostname,
    actualCost: 0,
    actualRamGain: 0,
    error,
  };
}

function createEmptyResult(plan: PurchasedServerPlan): PurchasedServerExecutionResult {
  return {
    status: "failed",
    actionsRequested: plan.steps.length,
    actionsSucceeded: 0,
    actionsFailed: 0,
    actionsSkipped: 0,
    amountSpent: 0,
    ramGained: 0,
    createdServers: [],
    replacedServers: [],
    errors: [],
    actionResults: [],
  };
}

function determineStatus(result: PurchasedServerExecutionResult): PurchasedServerExecutionStatus {
  if (result.actionsFailed === 0 && result.actionsSkipped === 0) {
    return "completed";
  }

  if (result.actionsSucceeded > 0) {
    return "partially-completed";
  }

  return "failed";
}

function canAfford(ns: NS, cost: number, reserve: number): boolean {
  return ns.getServerMoneyAvailable("home") - cost >= reserve;
}

function calculateSpent(beforeMoney: number, afterMoney: number, fallback: number): number {
  const delta = beforeMoney - afterMoney;

  if (delta > 0) {
    return delta;
  }

  return fallback;
}

function isPowerOfTwo(value: number): boolean {
  return Number.isInteger(value) && value > 0 && (value & (value - 1)) === 0;
}
