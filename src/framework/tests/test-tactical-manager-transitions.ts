import type { NS } from "@ns";
import { runMoneyManager } from "../managers/money-manager";
import { runXpManager } from "../managers/xp-manager";
import { createRamBudget } from "../scheduler/ram-allocator";

export async function main(ns: NS): Promise<void> {
  const fallback = await runMoneyManager(fakeNs(true), {
    target: "target",
    ramBudget: budget(8),
    homeReservedRam: 0,
    executionMode: "lightweight-fallback",
  });
  assertEqual(fallback.mode, "lightweight-fallback", "Fallback mode must route through MoneyManager.");
  assertEqual(fallback.launchedThreads, 4, "Fallback must report actually launched threads.");

  const prepare = await runMoneyManager(fakeNs(false), {
    target: "target",
    ramBudget: budget(8),
    homeReservedRam: 0,
    executionMode: "prepare",
  });
  assertEqual(prepare.mode, "prepare", "MoneyManager must route unprepared targets to PrepareEngine.");
  assertEqual(prepare.launchedThreads > 0, true, "Preparation must launch real work.");

  const money = await runMoneyManager(fakeNs(true), {
    target: "target",
    ramBudget: budget(12),
    homeReservedRam: 0,
    executionMode: "money-engine",
  });
  assertEqual(money.mode, "money-engine", "Prepared money target must route to MoneyEngine.");
  assertEqual(money.plannedThreads, 6, "Money plan must expose scheduled threads.");

  const xpPrepare = await runXpManager(fakeNs(false), {
    target: "target",
    ramBudget: budget(8),
    homeReservedRam: 0,
    executionMode: "prepare",
  });
  assertEqual(xpPrepare.mode, "prepare", "XP transition must reuse PrepareEngine.");

  const xp = await runXpManager(fakeNs(true), {
    target: "target",
    ramBudget: budget(8),
    homeReservedRam: 0,
    executionMode: "xp-engine",
  });
  assertEqual(xp.mode, "xp-engine", "Prepared XP target must route to XPEngine.");
  assertEqual(xp.launchedThreads, 4, "XP engine must report actually launched threads.");

  ns.tprint("[TEST] tactical-manager-transitions: 8/8 PASS.");
}

function budget(ram: number) {
  return createRamBudget([{ host: "worker", ram }]);
}

function fakeNs(prepared: boolean): NS {
  let pid = 0;
  return {
    getServerMoneyAvailable: () => prepared ? 1_000 : 100,
    getServerMaxMoney: () => 1_000,
    getServerSecurityLevel: () => prepared ? 1 : 3,
    getServerMinSecurityLevel: () => 1,
    getScriptRam: () => 2,
    weakenAnalyze: () => 0.05,
    growthAnalyze: () => 2,
    fileExists: () => true,
    getServerMaxRam: () => 64,
    getServerUsedRam: () => 0,
    scp: async () => true,
    exec: () => ++pid,
    print: () => undefined,
    tprint: () => undefined,
    getHackingLevel: () => 500,
    getServerRequiredHackingLevel: () => 1,
    hackAnalyzeChance: () => 1,
    format: { percent: String },
  } as unknown as NS;
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
