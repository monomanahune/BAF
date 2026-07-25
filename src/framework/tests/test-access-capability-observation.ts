import type { NS } from "@ns";
import { AccessCapabilityRepository } from "../progression/access-capability-repository";
import { ACCESS_PROGRAMS } from "../progression/access-program";
import { TEST_PROGRAM_PRICES, assert, assertEqual } from "./access-test-fixtures";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "TOR absent", run: () => assertEqual(observe({ tor: false }).torStatus, "absent", "Expected absent TOR.") },
    { name: "TOR present", run: () => assertEqual(observe({ tor: true }).torStatus, "present", "Expected present TOR.") },
    { name: "TOR ownership ignores stale network topology", run: testTorOwnershipIgnoresStaleScan },
    { name: "all program ownership combinations", run: testProgramCombinations },
    { name: "Singularity unavailable", run: testUnavailable },
    { name: "partial observation", run: testPartial },
    { name: "observation error", run: testError },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] access-capability-observation: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] access-capability-observation: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} access observation test(s) failed.`);
  ns.tprint(`[TEST] access-capability-observation: ${tests.length}/${tests.length} PASS.`);
}

function testTorOwnershipIgnoresStaleScan(): void {
  const observation = observe({ tor: true, scanReportsTor: false });
  assertEqual(observation.torOwned, true, "hasTorRouter must be authoritative even when scan(home) has not exposed darkweb.");
  assertEqual(observation.torStatus, "present", "A stale network topology must not cause post-purchase verification to fail.");
}

function testProgramCombinations(): void {
  for (let mask = 0; mask < 2 ** ACCESS_PROGRAMS.length; mask++) {
    const owned = ACCESS_PROGRAMS.filter((_, index) => (mask & (1 << index)) !== 0);
    const observation = observe({ tor: true, owned });
    assertEqual(observation.ownedPrograms.join("|"), owned.join("|"), `Ownership mask ${mask} must be exact.`);
    for (const program of observation.programs) {
      assertEqual(program.owned, owned.includes(program.name), `${program.name} ownership mismatch for mask ${mask}.`);
    }
  }
}

function testUnavailable(): void {
  const observation = observe({ tor: true, singularity: false });
  assertEqual(observation.status, "unavailable", "Missing SF4 must be explicit.");
  assertEqual(observation.singularityAvailable, false, "Singularity capability must be false.");
}

function testPartial(): void {
  const observation = observe({ tor: true, priceFailure: "FTPCrack.exe" });
  assertEqual(observation.status, "partial", "One failed price must preserve a partial snapshot.");
  assertEqual(observation.programs.find((program) => program.name === "BruteSSH.exe")?.status, "observed", "Other prices must remain usable.");
  assertEqual(observation.programs.find((program) => program.name === "FTPCrack.exe")?.status, "failed", "Failed price must remain explicit.");
}

function testError(): void {
  const observation = observe({ scanFailure: true });
  assertEqual(observation.status, "failed", "Core network/TOR failure must fail the observation.");
  assert(observation.errors.some((error) => error.includes("observation failed")), "Failure diagnostics must be retained.");
}

function observe(options: {
  tor?: boolean;
  owned?: readonly string[];
  singularity?: boolean;
  priceFailure?: string;
  scanFailure?: boolean;
  scanReportsTor?: boolean;
} = {}) {
  return new AccessCapabilityRepository(fakeNs(options)).observe({ observedAt: 1_000 });
}

function fakeNs(options: {
  tor?: boolean;
  owned?: readonly string[];
  singularity?: boolean;
  priceFailure?: string;
  scanFailure?: boolean;
  scanReportsTor?: boolean;
}): NS {
  const tor = options.tor ?? false;
  const scanReportsTor = options.scanReportsTor ?? tor;
  const owned = new Set(options.owned ?? []);
  const singularity = options.singularity ?? true;
  return {
    hasTorRouter: () => tor,
    scan: (host: string) => {
      if (options.scanFailure) throw new Error("scan unavailable");
      if (host === "home") return scanReportsTor ? ["alpha", "darkweb"] : ["alpha"];
      return ["home"];
    },
    getServerMoneyAvailable: () => 10_000_000,
    fileExists: (file: string) => owned.has(file),
    getServerMaxRam: (host: string) => host === "alpha" ? 8 : host === "home" ? 32 : 0,
    getServerUsedRam: () => 0,
    hasRootAccess: (host: string) => host === "home",
    getServerNumPortsRequired: (host: string) => host === "alpha" ? 1 : 0,
    getResetInfo: () => ({ currentNode: 2, ownedSF: new Map(singularity ? [[4, 3]] : []) }),
    singularity: {
      purchaseTor: () => true,
      purchaseProgram: () => true,
      getDarkwebPrograms: () => [...ACCESS_PROGRAMS],
      getDarkwebProgramCost: (program: string) => {
        if (options.priceFailure === program) throw new Error("price unavailable");
        return TEST_PROGRAM_PRICES[program as keyof typeof TEST_PROGRAM_PRICES];
      },
    },
  } as unknown as NS;
}
