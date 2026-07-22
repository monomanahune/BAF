import {
  ACCESS_PROGRAMS,
  TOR_ROUTER_COST,
  type AccessProgramName,
  type AccessProgramObservation,
  type AccessServerObservation,
} from "../progression/access-program";

export const TEST_PROGRAM_PRICES: Readonly<Record<AccessProgramName, number>> = Object.freeze({
  "BruteSSH.exe": 500_000,
  "FTPCrack.exe": 1_500_000,
  "relaySMTP.exe": 5_000_000,
  "HTTPWorm.exe": 30_000_000,
  "SQLInject.exe": 250_000_000,
});

export function accessObservation(
  overrides: Partial<AccessProgramObservation> = {}
): AccessProgramObservation {
  const ownedPrograms = Object.freeze([...(overrides.ownedPrograms ?? [])]);
  const torOwned = overrides.torOwned ?? true;
  const programs = ACCESS_PROGRAMS.map((name) => {
    const owned = ownedPrograms.includes(name);
    return Object.freeze({
      name,
      owned,
      status: owned ? "owned" as const : torOwned ? "observed" as const : "tor-required" as const,
      price: owned ? 0 : torOwned ? TEST_PROGRAM_PRICES[name] : null,
      explanation: owned ? "owned" : torOwned ? "observed" : "TOR required",
    });
  });
  const servers = Object.freeze(overrides.servers ? [...overrides.servers] : [
    accessServer("alpha", 1, 8),
    accessServer("beta", 2, 64),
    accessServer("gamma", 2, 16),
    accessServer("delta", 3, 128),
  ]);
  const observedAt = overrides.observedAt ?? 1_000;
  return Object.freeze({
    id: overrides.id ?? `observation:${observedAt}`,
    observedAt,
    status: "complete",
    torOwned,
    torStatus: torOwned ? "present" : "absent",
    torPrice: TOR_ROUTER_COST,
    ownedPrograms,
    availablePrograms: Object.freeze(programs
      .filter((program) => program.status === "observed" && program.price !== null)
      .map((program) => Object.freeze({ name: program.name, price: program.price as number }))),
    programs: Object.freeze(programs),
    servers,
    money: 1_000_000_000,
    singularityAvailable: true,
    purchaseTorAvailable: true,
    purchaseProgramAvailable: true,
    warnings: Object.freeze([]),
    errors: Object.freeze([]),
    ...overrides,
  });
}

export function accessServer(
  hostname: string,
  requiredPorts: number,
  maxRam: number,
  overrides: Partial<AccessServerObservation> = {}
): AccessServerObservation {
  return Object.freeze({
    hostname,
    rooted: false,
    requiredPorts,
    maxRam,
    usedRam: 0,
    freeRam: maxRam,
    tacticallyRelevant: maxRam > 0,
    ...overrides,
  });
}

export function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}

export function assert(condition: boolean, message: string): void {
  if (!condition) throw new Error(message);
}
