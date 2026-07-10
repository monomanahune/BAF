import type { NS } from "@ns";
import type { ExecutionRequest } from "../core/execution-request";
import { planExecutionRequests } from "../core/execution-engine";
import { createRamBudget } from "../scheduler/ram-allocator";

export async function main(ns: NS): Promise<void> {
  runAtomicBatchPlanRegressionTest();
  ns.tprint("Atomic batch plan regression test passed.");
}

function runAtomicBatchPlanRegressionTest(): void {
  const fakeNs = {
    fileExists: () => true,
    getScriptRam: () => 2,
    getServerMaxRam: () => 64,
    getServerUsedRam: () => 0,
    tprint: () => undefined,
  } as unknown as NS;

  const requests: ExecutionRequest[] = [
    {
      role: "money",
      script: "hack-once.js",
      threads: 3,
      args: ["n00dles", 0],
      priority: 100,
    },
    {
      role: "money",
      script: "grow-once.js",
      threads: 2,
      args: ["n00dles", 0],
      priority: 100,
    },
  ];

  const tooSmallPlan = planExecutionRequests(fakeNs, requests, {
    homeReservedRam: 0,
    ramBudget: createRamBudget([{ host: "batch-host", ram: 8 }]),
  });

  if (tooSmallPlan !== null) {
    throw new Error("Expected atomic batch planning to fail before launch.");
  }

  const fittingPlan = planExecutionRequests(fakeNs, requests, {
    homeReservedRam: 0,
    ramBudget: createRamBudget([
      { host: "batch-a", ram: 6 },
      { host: "batch-b", ram: 4 },
    ]),
  });

  if (!fittingPlan) {
    throw new Error("Expected atomic batch planning to fit the full group.");
  }

  const plannedThreads = fittingPlan.requests.reduce(
    (sum, item) =>
      sum + item.allocations.reduce((inner, allocation) => inner + allocation.threads, 0),
    0
  );

  if (plannedThreads !== 5) {
    throw new Error(`Expected 5 planned threads, got ${plannedThreads}.`);
  }
}
