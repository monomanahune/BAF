import type { NS } from "@ns";
import { runRootExpansion } from "../engines/root-engine";
import { assertEqual } from "./access-test-fixtures";

type TestCase = Readonly<{ name: string; run: () => void }>;

export async function main(ns: NS): Promise<void> {
  const tests: readonly TestCase[] = [
    { name: "one new server", run: testOne },
    { name: "multiple new servers", run: testMultiple },
    { name: "one failure does not block others", run: testFailureIsolation },
    { name: "no new server", run: testNone },
  ];
  let failures = 0;
  for (const test of tests) {
    try {
      test.run();
      ns.tprint(`[TEST][PASS] root-expansion: ${test.name}`);
    } catch (error) {
      failures++;
      ns.tprint(`[TEST][FAIL] root-expansion: ${test.name} | ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  if (failures > 0) throw new Error(`${failures} root expansion test(s) failed.`);
  ns.tprint(`[TEST] root-expansion: ${tests.length}/${tests.length} PASS.`);
}

function testOne(): void {
  const result = runRootExpansion(fakeNs(["alpha"]));
  assertEqual(result.newRootedHostCount, 1, "Expected one root.");
  assertEqual(result.newUsableRam, 8, "Expected alpha RAM.");
}

function testMultiple(): void {
  const result = runRootExpansion(fakeNs(["alpha", "beta", "gamma"]));
  assertEqual(result.newRootedHostCount, 3, "Expected all rootable servers.");
  assertEqual(result.newUsableRam, 56, "Expected aggregate RAM.");
}

function testFailureIsolation(): void {
  const result = runRootExpansion(fakeNs(["alpha", "beta", "gamma"], "beta"));
  assertEqual(result.rootedServers.map((server) => server.hostname).join(","), "alpha,gamma", "Root must continue after beta failure.");
  assertEqual(result.failures[0]?.hostname, "beta", "Failed host must be traceable.");
}

function testNone(): void {
  const result = runRootExpansion(fakeNs([], null, true));
  assertEqual(result.newRootedHostCount, 0, "Already rooted network must be stable.");
  assertEqual(result.attemptedServers.length, 0, "No redundant nuke attempt expected.");
}

function fakeNs(hosts: readonly string[], failingHost: string | null = null, initiallyRooted = false): NS {
  const rooted = new Set<string>(["home", ...(initiallyRooted ? hosts : [])]);
  const ram: Readonly<Record<string, number>> = { alpha: 8, beta: 16, gamma: 32 };
  return {
    scan: (host: string) => host === "home" ? [...hosts] : ["home"],
    fileExists: (file: string) => file === "BruteSSH.exe",
    hasRootAccess: (host: string) => rooted.has(host),
    getServerNumPortsRequired: () => 1,
    brutessh: () => undefined,
    ftpcrack: () => undefined,
    relaysmtp: () => undefined,
    httpworm: () => undefined,
    sqlinject: () => undefined,
    nuke: (host: string) => {
      if (host === failingHost) throw new Error("nuke rejected");
      rooted.add(host);
    },
    getServerMaxRam: (host: string) => ram[host] ?? 0,
    getServerUsedRam: () => 0,
    tprint: () => undefined,
  } as unknown as NS;
}
