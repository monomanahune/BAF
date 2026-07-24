import type { NS } from "@ns";
import { runBatchEngine, runBatchEngineDetailed } from "../engines/batch-engine";
import { createRamBudget } from "../scheduler/ram-allocator";

export async function main(ns: NS): Promise<void> {
  await runBatchEngineRegressionTest();
  ns.tprint("Batch engine regression test passed.");
}

async function runBatchEngineRegressionTest(): Promise<void> {
  const tooSmallNs = createBatchEngineNs();

  const tooSmall = await runBatchEngine(tooSmallNs, {
    target: "n00dles",
    ramBudget: createRamBudget([{ host: "batch-host", ram: 6 }]),
    homeReservedRam: 0,
    requestedHackRatio: 0.05,
    spacingMs: 200,
  });

  if (tooSmall) {
    throw new Error("Expected batch engine to reject an unfitting atomic batch.");
  }

  if (tooSmallNs.execCalls.length !== 0) {
    throw new Error("Expected no scripts to launch when atomic batch planning fails.");
  }

  const fittingNs = createBatchEngineNs();

  const fitting = await runBatchEngine(fittingNs, {
    target: "n00dles",
    ramBudget: createRamBudget([{ host: "batch-host", ram: 8 }]),
    homeReservedRam: 0,
    requestedHackRatio: 0.05,
    spacingMs: 200,
  });

  if (!fitting) {
    throw new Error("Expected batch engine to launch a fitting atomic batch.");
  }

  if (fittingNs.execCalls.length !== 4) {
    throw new Error(`Expected 4 batch launches, got ${fittingNs.execCalls.length}.`);
  }

  const multiNs = createBatchEngineNs();

  const multi = await runBatchEngineDetailed(multiNs, {
    target: "n00dles",
    ramBudget: createRamBudget([{ host: "batch-host", ram: 24 }]),
    homeReservedRam: 0,
    requestedHackRatio: 0.05,
    spacingMs: 200,
  });

  if (!multi.success) {
    throw new Error("Expected multi-group batch engine to launch.");
  }

  if (multi.batchGroups !== 3) {
    throw new Error(`Expected 3 batch groups, got ${multi.batchGroups}.`);
  }

  if (multiNs.execCalls.length !== 12) {
    throw new Error(`Expected 12 batch launches, got ${multiNs.execCalls.length}.`);
  }
}

interface BatchEngineFakeNs extends NS {
  execCalls: string[];
}

function createBatchEngineNs(): BatchEngineFakeNs {
  const execCalls: string[] = [];

  return {
    execCalls,
    getScriptRam: () => 2,
    getHackTime: () => 1_000,
    getGrowTime: () => 1_000,
    getWeakenTime: () => 1_000,
    getServerMaxMoney: () => 1_000_000,
    hackAnalyze: () => 0.05,
    hackAnalyzeChance: () => 1,
    growthAnalyze: () => 1,
    hackAnalyzeSecurity: () => 0.002,
    growthAnalyzeSecurity: () => 0.004,
    weakenAnalyze: () => 0.05,
    fileExists: () => true,
    getServerMaxRam: () => 64,
    getServerUsedRam: () => 0,
    scp: async () => true,
    exec: (script: string) => {
      execCalls.push(script);
      return execCalls.length;
    },
    print: () => undefined,
    tprint: () => undefined,
    format: {
      percent: (value: number) => String(value),
    },
  } as unknown as BatchEngineFakeNs;
}
