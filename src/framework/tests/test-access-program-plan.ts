import type { NS } from "@ns";
import { ACCESS_PROGRAMS, planAccessPrograms } from "../progression/access-program";

export async function main(ns: NS): Promise<void> {
  testTorPlan();
  testReserve();
  testProgramOrder();
  ns.tprint("[TEST] access-program-plan: 3/3 PASS.");
}

function testTorPlan(): void {
  const plan = planAccessPrograms({
    observedAt: 1,
    torOwned: false,
    ownedPrograms: [],
    availablePrograms: [],
    money: 1_000_000,
    singularityAvailable: true,
    warnings: [],
  }, 500_000);
  assertEqual(plan.purchases[0]?.name, "TOR", "Expected TOR first.");
}

function testReserve(): void {
  const plan = planAccessPrograms({
    observedAt: 1,
    torOwned: false,
    ownedPrograms: [],
    availablePrograms: [],
    money: 300_000,
    singularityAvailable: true,
    warnings: [],
  }, 200_000);
  assertEqual(plan.purchases.length, 0, "Reserve must prevent TOR purchase.");
}

function testProgramOrder(): void {
  const plan = planAccessPrograms({
    observedAt: 1,
    torOwned: true,
    ownedPrograms: [],
    availablePrograms: ACCESS_PROGRAMS.map((name, index) => ({ name, price: index + 1 })),
    money: 1_000,
    singularityAvailable: true,
    warnings: [],
  }, 0);
  assertEqual(plan.purchases.map((purchase) => purchase.name).join(","), ACCESS_PROGRAMS.join(","), "Expected explicit useful port order.");
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
