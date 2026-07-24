import type { NS } from "@ns";
import { planMoneyTargetPortfolio } from "../decision/money-target-portfolio";
import { runMoneyPortfolioEngine } from "../engines/money-portfolio-engine";
import { runMoneyManager } from "../managers/money-manager";
import type { TargetExecutionCandidate } from "../decision/target-execution-decision";
import {
  createRamBudget,
  getRamBudgetTotal,
  mergeRamBudgets,
} from "../scheduler/ram-allocator";

export async function main(ns: NS): Promise<void> {
  testDeterministicEfficiencyOrder();
  testPreparationSelection();
  await testResidualSpillsToSecondTarget();
  await testMoneyManagerIntegration();
  await testResidualRecyclesToXp();
  ns.tprint("[TEST] money-target-portfolio: 5/5 PASS.");
}

function testDeterministicEfficiencyOrder(): void {
  const fixture = fakeNs();
  const candidates = [
    candidate("secondary", true),
    candidate("primary", true),
  ];
  const first = planMoneyTargetPortfolio(fixture, options(candidates, 160));
  const second = planMoneyTargetPortfolio(fixture, options([...candidates].reverse(), 160));

  assertEqual(first.entries[0]?.target, "primary", "Higher money/GB/s target must rank first.");
  assertEqual(first.entries[1]?.target, "secondary", "Secondary target must remain available for residual RAM.");
  assertEqual(JSON.stringify(first), JSON.stringify(second), "Portfolio order must be deterministic for identical facts.");
  assert(Object.isFrozen(first) && Object.isFrozen(first.entries), "Portfolio output must be immutable.");
}

function testPreparationSelection(): void {
  const fixture = fakeNs();
  const plan = planMoneyTargetPortfolio(fixture, options([
    candidate("prep-large", false, { preparationRam: 20, expectedMoneyPerSecond: 100 }),
    candidate("prep-efficient", false, { preparationRam: 10, expectedMoneyPerSecond: 80 }),
  ], 160));

  assertEqual(plan.preparationCandidate?.target, "prep-efficient", "Residual preparation must use explicit money/preparation-RAM efficiency.");
}

async function testResidualSpillsToSecondTarget(): Promise<void> {
  const fixture = fakeNs();
  const plan = planMoneyTargetPortfolio(fixture, options([
    candidate("secondary", true),
    candidate("primary", true),
  ], 160));
  const result = await runMoneyPortfolioEngine(fixture, plan, {
    ramBudget: createRamBudget([{ host: "worker", ram: 160 }]),
    homeReservedRam: 0,
    spacingMs: 500,
  });

  assertEqual(result.success, true, "Combined multi-target execution must launch atomically.");
  assertEqual(result.allocations.length, 2, "Residual budget must spill to a second target.");
  assertEqual(result.allocations[0]?.batchGroups, 10, "Primary target must stop at its independent 30% safety cap.");
  assertEqual(result.allocations[1]?.batchGroups, 10, "Secondary target must receive its own independent safe groups.");
  assertEqual(result.execution.plannedRam, 160, "Combined plan must consume the full fitting budget.");
  assertEqual(result.residualRam, 0, "No RAM should remain when two exact target capacities fill the budget.");
  assertEqual(fixture.execCalls.length, 80, "Twenty HWGW groups must create eighty worker launches.");
}

async function testMoneyManagerIntegration(): Promise<void> {
  const fixture = fakeNs();
  const result = await runMoneyManager(fixture, {
    target: "primary",
    targetCandidates: [candidate("primary", true), candidate("secondary", true)],
    ramBudget: createRamBudget([{ host: "worker", ram: 160 }]),
    homeReservedRam: 0,
    executionMode: "batch",
  });

  assertEqual(result.mode, "batch", "MoneyManager must retain its existing batch boundary.");
  assertEqual(result.targetAllocations.length, 2, "MoneyManager must orchestrate the ranked multi-target portfolio.");
  assertEqual(result.residualRam, 0, "MoneyManager diagnostics must expose the actual portfolio residual.");
}

async function testResidualRecyclesToXp(): Promise<void> {
  const fixture = fakeNs();
  const result = await runMoneyManager(fixture, {
    target: "primary",
    targetCandidates: [candidate("primary", true), candidate("secondary", true)],
    ramBudget: createRamBudget([{ host: "worker", ram: 170 }]),
    homeReservedRam: 0,
    executionMode: "batch",
  });
  const xpBudget = mergeRamBudgets(
    createRamBudget([{ host: "worker", ram: 40 }]),
    result.residualBudget
  );

  assertEqual(result.residualRam, 10, "A fragment that cannot form another complete batch must remain explicit.");
  assertEqual(getRamBudgetTotal(result.residualBudget), 10, "Residual budget must retain its exact host slice.");
  assertEqual(getRamBudgetTotal(xpBudget), 50, "Final money residual must be recyclable into the XP budget.");
}

function options(candidates: readonly TargetExecutionCandidate[], availableRam: number) {
  return {
    candidates,
    availableRam,
    requestedHackRatio: 0.03,
    maximumTotalHackRatio: 0.30,
    maximumTargets: 12,
  };
}

function candidate(
  target: string,
  prepared: boolean,
  overrides: Partial<TargetExecutionCandidate> = {}
): TargetExecutionCandidate {
  return Object.freeze({
    target,
    mode: prepared ? "batch" : "prepare",
    prepared,
    preparationRam: prepared ? 0 : 10,
    ramRequirement: 8,
    expectedMoneyPerSecond: target === "primary" ? 60_000_000 : 30_000_000,
    expectedXpPerSecond: 0,
    score: target === "primary" ? 2 : 1,
    explanation: "test",
    ...overrides,
  });
}

interface PortfolioFakeNs extends NS {
  readonly execCalls: string[];
}

function fakeNs(): PortfolioFakeNs {
  const execCalls: string[] = [];
  return {
    execCalls,
    getScriptRam: () => 2,
    hackAnalyze: () => 0.03,
    growthAnalyze: () => 1,
    hackAnalyzeSecurity: () => 0.002,
    growthAnalyzeSecurity: () => 0.004,
    weakenAnalyze: () => 0.05,
    getHackTime: () => 1_000,
    getGrowTime: () => 1_000,
    getWeakenTime: () => 1_000,
    getServerMaxMoney: (target: string) => target === "primary" ? 2_000_000_000 : 1_000_000_000,
    getServerMoneyAvailable: (target: string) => target === "primary" ? 2_000_000_000 : 1_000_000_000,
    getServerSecurityLevel: () => 1,
    getServerMinSecurityLevel: () => 1,
    hackAnalyzeChance: () => 1,
    fileExists: () => true,
    getServerMaxRam: () => 256,
    getServerUsedRam: () => 0,
    scp: async () => true,
    exec: (script: string) => {
      execCalls.push(script);
      return execCalls.length;
    },
    kill: () => true,
    print: () => undefined,
    tprint: () => undefined,
  } as unknown as PortfolioFakeNs;
}

function assert(value: boolean, message: string): void {
  if (!value) throw new Error(message);
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
