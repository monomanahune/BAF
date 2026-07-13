import type { NS } from "@ns";
import type {
  AugmentationCapability,
  AugmentationCapabilityObservation,
  AugmentationFactionReputationObservation,
  AugmentationObservation,
  AugmentationSnapshot,
} from "../augmentations/augmentation-observation";
import {
  AugmentationStrategicOpportunityEvaluator,
  type AugmentationPlanningService,
  type AugmentationStrategicEvaluationResult,
} from "../augmentations/augmentation-opportunity-evaluator";
import { AugmentationPurchasePlanner } from "../augmentations/augmentation-purchase-planner";
import type {
  AugmentationPlanningIssue,
  AugmentationPurchasePlan,
  AugmentationPurchasePlanningRequest,
  AugmentationPurchasePlanningResult,
  AugmentationPurchaseTarget,
} from "../augmentations/augmentation-purchase-planning";
import { BITBURNER_3_0_1_PRICING_DEFAULTS } from "../augmentations/augmentation-pricing-model";
import {
  createAugmentationTargetPortfolio,
  type AugmentationTargetPortfolio,
} from "../augmentations/augmentation-target-portfolio";
import { InfrastructureStrategicOpportunityEvaluator } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import { AdvisoryStrategicDecisionEngine } from "../strategy/strategic-decision-engine";
import type { StrategicEvaluationContext } from "../strategy/strategic-decision";

interface TestCase {
  readonly name: string;
  readonly run: () => void;
}

interface AugmentationInput {
  readonly name: string;
  readonly factions?: readonly string[];
  readonly price?: number | null;
  readonly reputationRequired?: number | null;
  readonly prerequisites?: readonly string[] | null;
  readonly installedCount?: number;
  readonly purchasedCount?: number;
  readonly repeatable?: boolean;
}

const OBSERVED_AT = 456_789;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "planned maps to one executable opportunity", run: testPlanned },
    { name: "unaffordable complete maps to one theoretical opportunity", run: testUnaffordable },
    { name: "incomplete unaffordable never maps to theoretical", run: testIncompleteUnaffordable },
    { name: "already satisfied maps to no opportunity", run: testNothingToPlan },
    { name: "blocked preserves blockers", run: testBlocked },
    { name: "partial preserves unknown facts", run: testPartial },
    { name: "invalid planner result fails evaluation", run: testInvalid },
    { name: "failed planner result fails evaluation", run: testFailed },
    { name: "unsupported goal skips planner", run: testUnsupportedGoal },
    { name: "unaligned objective skips planner", run: testUnalignedObjective },
    { name: "structurally invalid portfolio skips planner", run: testInvalidPortfolio },
    { name: "budget reserve and options propagate unchanged", run: testBudgetPropagation },
    { name: "cost class alignment and absent metrics map exactly", run: testOpportunityMapping },
    { name: "traceability retains the complete immutable chain", run: testTraceability },
    { name: "semantically reordered portfolio is deterministic", run: testDeterminism },
    { name: "infrastructure and augmentations are order-independent", run: testDecisionEngineOrder },
    { name: "evaluation performs no runtime mutation", run: testNoMutation },
  ];
  let failures = 0;

  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] augmentation-opportunity-evaluator: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] augmentation-opportunity-evaluator: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (failures > 0) {
    throw new Error(`${failures} augmentation opportunity evaluator test(s) failed.`);
  }

  ns.tprint(`[TEST] Augmentation opportunity evaluator: ${tests.length}/${tests.length} PASS.`);
}

function testPlanned(): void {
  const result = evaluate(snapshot([augmentation("A")]), portfolio([target("A")]), context());
  assertEqual(result.planningResult?.status, "planned", "Expected planned result.");
  assertEqual(result.executableOpportunities.length, 1, "Expected one executable opportunity.");
  assertEqual(result.theoreticalOpportunities.length, 0, "Expected no theoretical opportunity.");
}

function testUnaffordable(): void {
  const result = evaluate(
    snapshot([augmentation("A", { price: 100 })]),
    portfolio([target("A")]),
    context({ availableMoney: 99 })
  );
  assertEqual(result.planningResult?.status, "unaffordable", "Expected unaffordable result.");
  assertEqual(result.executableOpportunities.length, 0, "Expected no executable opportunity.");
  assertEqual(result.theoreticalOpportunities.length, 1, "Expected one theoretical opportunity.");
}

function testIncompleteUnaffordable(): void {
  const snap = snapshot([augmentation("A", { price: 100 })]);
  const real = planDirect(snap, [target("A")], 99, 0);
  const basePlan = requirePlan(real);
  const incompletePlan = Object.freeze({ ...basePlan, complete: false });
  const result = evaluate(
    snap,
    portfolio([target("A")]),
    context({ availableMoney: 99 }),
    fixedPlanner(Object.freeze({ ...real, plan: incompletePlan }))
  );
  assertEqual(result.status, "no-opportunity", "Expected conservative no-opportunity result.");
  assertEqual(result.theoreticalOpportunities.length, 0, "Incomplete plan must not become theoretical.");
}

function testNothingToPlan(): void {
  const result = evaluate(
    snapshot([augmentation("A", { installedCount: 1 })]),
    portfolio([target("A")]),
    context()
  );
  assertEqual(result.planningResult?.status, "nothing-to-plan", "Expected already-satisfied status.");
  assertNoOpportunities(result);
  assertIncludes(result.diagnostic, "already satisfied", "Expected explicit satisfied diagnostic.");
}

function testBlocked(): void {
  const result = evaluate(
    snapshot([augmentation("A", { factions: ["Faction B"] })]),
    portfolio([target("A")]),
    context()
  );
  assertEqual(result.planningResult?.status, "blocked", "Expected blocked status.");
  assertNoOpportunities(result);
  assertEqual(
    result.planningResult?.errors.some((issue) => issue.code === "no-eligible-offering-faction"),
    true,
    "Expected faction blocker to be preserved."
  );
}

function testPartial(): void {
  const result = evaluate(
    snapshot([augmentation("A", { price: null })]),
    portfolio([target("A")]),
    context()
  );
  assertEqual(result.planningResult?.status, "partial", "Expected partial status.");
  assertNoOpportunities(result);
  assertEqual(result.planningResult?.plan?.unknownFacts[0]?.code, "unknown-price", "Expected unknown price fact.");
}

function testInvalid(): void {
  const result = evaluate(
    snapshot([augmentation("A")]),
    portfolio([target("Unknown")]),
    context()
  );
  assertEqual(result.planningResult?.status, "invalid", "Expected planner invalid result.");
  assertEqual(result.status, "failed", "Planner invalid must fail evaluation.");
  assertEqual(result.errors.length > 0, true, "Expected validation diagnostics.");
}

function testFailed(): void {
  const failureIssue = issue("synthetic-failure", "synthetic planner failure");
  const failed: AugmentationPurchasePlanningResult = Object.freeze({
    status: "failed",
    plan: null,
    warnings: Object.freeze([]),
    errors: Object.freeze([failureIssue]),
    explanation: "Synthetic planner failure.",
  });
  const result = evaluate(
    snapshot([augmentation("A")]),
    portfolio([target("A")]),
    context(),
    fixedPlanner(failed)
  );
  assertEqual(result.status, "failed", "Planner failed must fail evaluation.");
  assertIncludes(result.errors[0]?.message ?? "", "synthetic planner failure", "Expected error preservation.");
}

function testUnsupportedGoal(): void {
  const counting = countingPlanner();
  const result = evaluate(
    snapshot([augmentation("A")]),
    portfolio([target("A")]),
    context({ strategicGoal: "reach-world-daemon" }),
    counting
  );
  assertEqual(result.status, "skipped", "Expected skipped result.");
  assertEqual(result.applicability, "unsupported-goal", "Expected unsupported-goal applicability.");
  assertEqual(counting.callCount(), 0, "Planner must not be called for unsupported goal.");
}

function testUnalignedObjective(): void {
  const counting = countingPlanner();
  const result = evaluate(
    snapshot([augmentation("A")]),
    portfolio([target("A")]),
    context({ activeObjective: "increase-hacking-level" }),
    counting
  );
  assertEqual(result.status, "skipped", "Expected skipped result.");
  assertEqual(result.applicability, "unaligned-objective", "Expected unaligned-objective applicability.");
  assertEqual(counting.callCount(), 0, "Planner must not be called for unaligned objective.");
}

function testInvalidPortfolio(): void {
  const counting = countingPlanner();
  const result = evaluate(
    snapshot([augmentation("A")]),
    portfolio([]),
    context(),
    counting
  );
  assertEqual(result.status, "failed", "Expected invalid portfolio failure.");
  assertEqual(result.applicability, "invalid-portfolio", "Expected invalid portfolio applicability.");
  assertEqual(counting.callCount(), 0, "Planner must not be called for invalid portfolio.");
}

function testBudgetPropagation(): void {
  let captured: AugmentationPurchasePlanningRequest | null = null;
  const delegate = new AugmentationPurchasePlanner();
  const planner: AugmentationPlanningService = {
    plan: (snap, request) => {
      captured = request;
      return delegate.plan(snap, request);
    },
  };
  const result = evaluate(
    snapshot([augmentation("A", { price: 100 })]),
    portfolio([target("A")]),
    context({ availableMoney: 1_000, financialReserve: 250 }),
    planner
  );
  const request = captured as AugmentationPurchasePlanningRequest | null;
  if (!request) throw new Error("Expected captured planner request.");
  assertEqual(request.availableMoney, 1_000, "Raw available money must propagate.");
  assertEqual(request.financialReserve, 250, "Reserve must propagate unchanged.");
  assertEqual(request.targets, result.portfolio.targets, "Portfolio targets must be passed as one indivisible set.");
  assertEqual(result.planningResult?.plan?.spendableBudget, 750, "Planner must calculate spendable budget.");
}

function testOpportunityMapping(): void {
  const result = evaluate(
    snapshot([augmentation("A", { price: 123 })]),
    portfolio([target("A")], {
      strategicClass: "optimization",
      alignedObjectives: ["acquire-augmentations", "increase-hacking-level"],
      impact: { completionProgress: 0.25 },
    }),
    context()
  );
  const opportunity = requireOpportunity(result);
  const plan = requirePlan(requirePlanningResult(result));
  assertEqual(opportunity.cost, plan.totalProjectedCost, "Opportunity cost must be exact plan cost.");
  assertEqual(opportunity.strategicClass, "optimization", "Strategic class must come from portfolio.");
  assertEqual(opportunity.objectives?.join(","), "acquire-augmentations,increase-hacking-level", "Aligned objectives must propagate.");
  assertEqual(opportunity.impact.completionProgress, 0.25, "Only explicit impact must propagate.");
  assertEqual(opportunity.etaImpact, undefined, "ETA must remain absent without proof.");
  assertEqual(opportunity.efficiencyMetrics, undefined, "Efficiency must remain absent without proof.");
  assertEqual(opportunity.expectedValue, 0, "Required generic expectedValue must remain neutral.");
  assertEqual(opportunity.expectedValueAvailable, false, "Neutral generic value must be marked unavailable.");
}

function testTraceability(): void {
  const snap = snapshot([augmentation("A")]);
  const result = evaluate(snap, portfolio([target("A")]), context());
  const opportunity = requireOpportunity(result);
  const trace = opportunity.traceability;
  assertEqual(trace.portfolio, result.portfolio, "Trace must retain normalized portfolio reference.");
  assertEqual(trace.snapshot, snap, "Trace must retain snapshot reference.");
  assertEqual(trace.planningRequest, result.planningRequest, "Trace must retain planner request reference.");
  assertEqual(trace.planningResult, result.planningResult, "Trace must retain planner result reference.");
  assertEqual(trace.plan, result.planningResult?.plan, "Trace must retain plan reference.");
  assertEqual(trace.planId, trace.plan.planId, "Trace plan id must be verifiable.");
  assertEqual(trace.snapshotObservedAt, snap.observedAt, "Trace snapshot timestamp must be verifiable.");
  assertEqual(Object.isFrozen(trace), true, "Trace metadata must be immutable.");
  assertEqual(Object.isFrozen(opportunity), true, "Opportunity must be immutable.");
}

function testDeterminism(): void {
  const snap = snapshot([augmentation("A"), augmentation("B")]);
  const first = evaluate(
    snap,
    portfolio([target("B"), target("A")], {
      supportedGoals: ["maximize-augmentations", "complete-bitnode"],
      alignedObjectives: ["increase-hacking-level", "acquire-augmentations"],
    }),
    context()
  );
  const second = evaluate(
    snap,
    portfolio([target("A"), target("B")], {
      supportedGoals: ["complete-bitnode", "maximize-augmentations"],
      alignedObjectives: ["acquire-augmentations", "increase-hacking-level"],
    }),
    context()
  );
  assertEqual(
    JSON.stringify(first),
    JSON.stringify(second),
    "Non-semantic portfolio ordering must produce deeply equivalent normalized results."
  );
}

function testDecisionEngineOrder(): void {
  const strategicContext = context({
    availableMoney: 100_000,
    financialReserve: 10_000,
    strategicGoal: "build-compute-capacity",
    activeObjective: "increase-compute-capacity",
  });
  const augPortfolio = portfolio([target("A")], {
    supportedGoals: ["build-compute-capacity"],
    alignedObjectives: ["increase-compute-capacity"],
    strategicClass: "investment",
  });
  const augmentationEvaluator = new AugmentationStrategicOpportunityEvaluator({
    snapshot: snapshot([augmentation("A")]),
    portfolio: augPortfolio,
    pricing: BITBURNER_3_0_1_PRICING_DEFAULTS,
  });
  const infrastructureEvaluator = new InfrastructureStrategicOpportunityEvaluator(createInfrastructureNs());
  const engine = new AdvisoryStrategicDecisionEngine();
  const first = engine.evaluate(strategicContext, [infrastructureEvaluator, augmentationEvaluator]);
  const second = engine.evaluate(strategicContext, [augmentationEvaluator, infrastructureEvaluator]);

  assertEqual(first.status, "ambiguous", "Insufficient cross-domain evidence should remain ambiguous.");
  assertEqual(second.status, "ambiguous", "Registration order must not resolve ambiguity.");
  assertEqual(first.executableOpportunityCount, 2, "Expected both executable opportunities.");
  assertEqual(first.evaluatorResults.length, 2, "Expected both evaluator results to be preserved.");
  assertEqual(first.comparisonResult?.status, "ambiguous", "Comparison policy must own ambiguity.");
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Evaluator registration order must not change cycle result.");
}

function testNoMutation(): void {
  let runtimeMutationCount = 0;
  const planner: AugmentationPlanningService & {
    purchaseAugmentation: () => void;
    installAugmentations: () => void;
    softReset: () => void;
    mutationCount: () => number;
  } = {
    plan: (snap, request) => new AugmentationPurchasePlanner().plan(snap, request),
    purchaseAugmentation: () => { runtimeMutationCount++; },
    installAugmentations: () => { runtimeMutationCount++; },
    softReset: () => { runtimeMutationCount++; },
    mutationCount: () => runtimeMutationCount,
  };
  evaluate(snapshot([augmentation("A")]), portfolio([target("A")]), context(), planner);
  assertEqual(planner.mutationCount(), 0, "Evaluator must never call purchase, installation or reset capabilities.");
}

function evaluate(
  snap: AugmentationSnapshot,
  targetPortfolio: AugmentationTargetPortfolio,
  strategicContext: StrategicEvaluationContext,
  planner?: AugmentationPlanningService
): AugmentationStrategicEvaluationResult {
  return new AugmentationStrategicOpportunityEvaluator({
    snapshot: snap,
    portfolio: targetPortfolio,
    pricing: BITBURNER_3_0_1_PRICING_DEFAULTS,
    planner,
  }).evaluate(strategicContext);
}

function portfolio(
  targets: readonly AugmentationPurchaseTarget[],
  overrides: Partial<AugmentationTargetPortfolio> = {}
): AugmentationTargetPortfolio {
  return createAugmentationTargetPortfolio({
    id: overrides.id ?? "portfolio:test",
    title: overrides.title ?? "Explicit test portfolio",
    purpose: overrides.purpose ?? "Acquire the explicit test targets.",
    targets,
    supportedGoals: overrides.supportedGoals ?? ["complete-bitnode"],
    alignedObjectives: overrides.alignedObjectives ?? ["acquire-augmentations"],
    strategicClass: overrides.strategicClass ?? "progression",
    explanation: overrides.explanation ?? "Configured directly by the test.",
    requiredJustification: overrides.requiredJustification,
    impact: overrides.impact,
    etaImpact: overrides.etaImpact,
    efficiencyMetrics: overrides.efficiencyMetrics,
    evidence: overrides.evidence,
  });
}

function context(
  overrides: Partial<StrategicEvaluationContext> = {}
): StrategicEvaluationContext {
  return Object.freeze({
    availableMoney: overrides.availableMoney ?? 1_000,
    financialReserve: overrides.financialReserve ?? 0,
    horizonSeconds: overrides.horizonSeconds ?? 3_600,
    strategicGoal: overrides.strategicGoal ?? "complete-bitnode",
    activeObjective: overrides.activeObjective ?? "acquire-augmentations",
  });
}

function target(
  name: string,
  overrides: Partial<AugmentationPurchaseTarget> = {}
): AugmentationPurchaseTarget {
  return Object.freeze({
    name,
    desiredFinalCount: overrides.desiredFinalCount ?? 1,
    includePrerequisites: overrides.includePrerequisites ?? true,
    acceptableFactions: overrides.acceptableFactions,
    targetId: overrides.targetId,
  });
}

function augmentation(
  name: string,
  overrides: Omit<AugmentationInput, "name"> = {}
): AugmentationInput {
  return {
    name,
    factions: overrides.factions ?? ["Faction A"],
    price: overrides.price === undefined ? 100 : overrides.price,
    reputationRequired: overrides.reputationRequired === undefined ? 10 : overrides.reputationRequired,
    prerequisites: overrides.prerequisites === undefined ? [] : overrides.prerequisites,
    installedCount: overrides.installedCount ?? 0,
    purchasedCount: overrides.purchasedCount ?? 0,
    repeatable: overrides.repeatable ?? false,
  };
}

function snapshot(inputs: readonly AugmentationInput[]): AugmentationSnapshot {
  const joinedFactions = Object.freeze(["Faction A"]);
  const observations = inputs.map((input): AugmentationObservation => Object.freeze({
    name: input.name,
    offeredByFactions: Object.freeze([...(input.factions ?? [])].sort()),
    price: input.price === undefined ? 100 : input.price,
    reputationRequired: input.reputationRequired === undefined ? 10 : input.reputationRequired,
    prerequisites: input.prerequisites === null
      ? null
      : Object.freeze([...(input.prerequisites ?? [])].sort()),
    installedCount: input.installedCount ?? 0,
    purchasedCount: input.purchasedCount ?? 0,
    repeatable: input.repeatable ?? false,
    observableLevel: input.repeatable
      ? (input.installedCount ?? 0) + (input.purchasedCount ?? 0)
      : null,
    unavailableFacts: Object.freeze([]),
    warnings: Object.freeze([]),
  })).sort((a, b) => a.name.localeCompare(b.name));
  const factionReputations: readonly AugmentationFactionReputationObservation[] = Object.freeze([
    Object.freeze({ faction: "Faction A", reputation: 1_000, warnings: Object.freeze([]) }),
  ]);
  const installedAugmentations = observations
    .filter((entry) => entry.installedCount > 0)
    .map((entry) => Object.freeze({ name: entry.name, count: entry.installedCount }));
  const purchasedAugmentations = observations
    .filter((entry) => entry.purchasedCount > 0)
    .map((entry) => Object.freeze({ name: entry.name, count: entry.purchasedCount }));
  const capabilities = availableCapabilities();

  return Object.freeze({
    observedAt: OBSERVED_AT,
    capabilities,
    joinedFactions,
    factionReputations,
    installedAugmentations: Object.freeze(installedAugmentations),
    purchasedAugmentations: Object.freeze(purchasedAugmentations),
    factionOffers: Object.freeze([Object.freeze({
      faction: "Faction A",
      augmentations: Object.freeze(observations
        .filter((entry) => entry.offeredByFactions.includes("Faction A"))
        .map((entry) => entry.name)),
    })]),
    augmentations: Object.freeze(observations),
    warnings: Object.freeze([]),
  });
}

function availableCapabilities(): readonly AugmentationCapabilityObservation[] {
  const capabilities: readonly AugmentationCapability[] = [
    "singularity",
    "installed-augmentations",
    "purchased-augmentations",
    "joined-factions",
    "faction-offers",
    "faction-reputation",
    "augmentation-price",
    "augmentation-reputation",
    "augmentation-prerequisites",
  ];
  return Object.freeze(capabilities.map((capability) => Object.freeze({
    capability,
    status: "available" as const,
    explanation: `${capability} available`,
  })));
}

function planDirect(
  snap: AugmentationSnapshot,
  targets: readonly AugmentationPurchaseTarget[],
  availableMoney: number,
  financialReserve: number
): AugmentationPurchasePlanningResult {
  return new AugmentationPurchasePlanner().plan(snap, Object.freeze({
    snapshotObservedAt: snap.observedAt,
    targets,
    availableMoney,
    financialReserve,
    pricing: BITBURNER_3_0_1_PRICING_DEFAULTS,
  }));
}

function fixedPlanner(result: AugmentationPurchasePlanningResult): AugmentationPlanningService {
  return { plan: () => result };
}

function countingPlanner(): AugmentationPlanningService & { callCount: () => number } {
  let calls = 0;
  return {
    plan: (snap, request) => {
      calls++;
      return new AugmentationPurchasePlanner().plan(snap, request);
    },
    callCount: () => calls,
  };
}

function issue(code: string, message: string): AugmentationPlanningIssue {
  return Object.freeze({ code, message, targetIds: Object.freeze([]) });
}

function requirePlanningResult(
  result: AugmentationStrategicEvaluationResult
): AugmentationPurchasePlanningResult {
  if (!result.planningResult) throw new Error("Expected planning result.");
  return result.planningResult;
}

function requirePlan(result: AugmentationPurchasePlanningResult): AugmentationPurchasePlan {
  if (!result.plan) throw new Error(`Expected plan for ${result.status}.`);
  return result.plan;
}

function requireOpportunity(result: AugmentationStrategicEvaluationResult) {
  const opportunity = result.executableOpportunities[0]
    ?? result.theoreticalOpportunities[0];
  if (!opportunity) throw new Error("Expected augmentation opportunity.");
  return opportunity;
}

function assertNoOpportunities(result: AugmentationStrategicEvaluationResult): void {
  assertEqual(result.executableOpportunities.length, 0, "Expected no executable opportunity.");
  assertEqual(result.theoreticalOpportunities.length, 0, "Expected no theoretical opportunity.");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
  }
}

function assertIncludes(actual: string, expected: string, message: string): void {
  if (!actual.includes(expected)) {
    throw new Error(`${message} Expected ${JSON.stringify(actual)} to contain ${JSON.stringify(expected)}.`);
  }
}

interface FakeInfrastructureNs extends NS {
  executionCount(): number;
}

function createInfrastructureNs(): FakeInfrastructureNs {
  let executionCount = 0;
  const ram: Readonly<Record<string, number>> = { home: 64, n00dles: 16 };
  return {
    args: [],
    scan: (server: string) => server === "home" ? ["n00dles"] : ["home"],
    hasRootAccess: () => true,
    getServerMaxRam: (server: string) => ram[server] ?? 0,
    getServerMoneyAvailable: () => 100_000,
    executionCount: () => executionCount,
    killall: () => { executionCount++; return true; },
    cloud: {
      getServerNames: () => [],
      getServerLimit: () => 25,
      getRamLimit: () => 16,
      getServerCost: (serverRam: number) => serverRam * 1_000,
      getServerUpgradeCost: () => Infinity,
      purchaseServer: () => { executionCount++; return ""; },
      deleteServer: () => { executionCount++; return false; },
    },
  } as unknown as FakeInfrastructureNs;
}
