import type { NS } from "@ns";
import { runPrepareEngine } from "../engines/prepare-engine";
import { createRamBudget } from "../scheduler/ram-allocator";

export async function main(ns: NS): Promise<void> {
  await runPrepareEngineRegressionTest();
  ns.tprint("Prepare engine regression test passed.");
}

async function runPrepareEngineRegressionTest(): Promise<void> {
  const preparedNs = createPrepareEngineNs({
    money: 1_000,
    maxMoney: 1_000,
    security: 1,
    minSecurity: 1,
  });

  const prepared = await runPrepareEngine(preparedNs, {
    target: "n00dles",
    ramBudget: createRamBudget([{ host: "prep-host", ram: 8 }]),
    homeReservedRam: 0,
  });

  if (prepared !== "prepared") {
    throw new Error(`Expected prepared status, got ${prepared}.`);
  }

  if (preparedNs.execCalls.length !== 0) {
    throw new Error("Expected no launch for an already prepared target.");
  }

  const weakenNs = createPrepareEngineNs({
    money: 1_000,
    maxMoney: 1_000,
    security: 3,
    minSecurity: 1,
  });

  const weaken = await runPrepareEngine(weakenNs, {
    target: "n00dles",
    ramBudget: createRamBudget([{ host: "prep-host", ram: 8 }]),
    homeReservedRam: 0,
  });

  if (weaken !== "weaken") {
    throw new Error(`Expected weaken status, got ${weaken}.`);
  }

  if (weakenNs.execCalls[0] !== "weaken-once.js") {
    throw new Error("Expected prepare engine to launch weaken-once.js.");
  }

  const growNs = createPrepareEngineNs({
    money: 100,
    maxMoney: 1_000,
    security: 1,
    minSecurity: 1,
  });

  const grow = await runPrepareEngine(growNs, {
    target: "n00dles",
    ramBudget: createRamBudget([{ host: "prep-host", ram: 8 }]),
    homeReservedRam: 0,
  });

  if (grow !== "grow") {
    throw new Error(`Expected grow status, got ${grow}.`);
  }

  if (growNs.execCalls[0] !== "grow-once.js") {
    throw new Error("Expected prepare engine to launch grow-once.js.");
  }
}

interface PrepareEngineFakeNs extends NS {
  execCalls: string[];
}

function createPrepareEngineNs(options: {
  money: number;
  maxMoney: number;
  security: number;
  minSecurity: number;
}): PrepareEngineFakeNs {
  const execCalls: string[] = [];

  return {
    execCalls,
    getServerMoneyAvailable: () => options.money,
    getServerMaxMoney: () => options.maxMoney,
    getServerSecurityLevel: () => options.security,
    getServerMinSecurityLevel: () => options.minSecurity,
    getScriptRam: () => 2,
    weakenAnalyze: () => 0.05,
    growthAnalyze: () => 2,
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
  } as unknown as PrepareEngineFakeNs;
}
