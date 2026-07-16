import type { TargetGoal } from "../common/targeting";

export type EarlyGameProfileId =
  | "minimal"
  | "distributed-lightweight"
  | "tactical-ready"
  | "normal-runtime";

export type EarlyGameWorkerKind = "xp-lightweight" | "money-lightweight";

export interface EarlyGameManagedProcess {
  readonly host: string;
  readonly pid: number;
  readonly filename: string;
  readonly threads: number;
  readonly args: readonly (string | number | boolean)[];
  readonly target: string | null;
  readonly marker: string;
}

export interface EarlyGameServerObservation {
  readonly hostname: string;
  readonly maxRam: number;
  readonly usedRam: number;
  readonly freeRam: number;
  readonly rooted: boolean;
  readonly rootable: boolean;
  readonly requiredPorts: number;
  readonly requiredHackingLevel: number;
  readonly maxMoney: number;
  readonly hackable: boolean;
  readonly workerScriptsPresent: readonly string[];
}

export interface EarlyGameScriptRamCost {
  readonly script: string;
  readonly ram: number;
  readonly available: boolean;
}

export interface EarlyGameCapabilityObservation {
  readonly id: string;
  readonly observedAt: number;
  readonly homeMaxRam: number;
  readonly homeUsedRam: number;
  readonly homeFreeRam: number;
  readonly homeReserve: number;
  readonly discoveredServers: readonly string[];
  readonly servers: readonly EarlyGameServerObservation[];
  readonly rootedServers: readonly string[];
  readonly rootableServers: readonly string[];
  readonly totalRootedRam: number;
  readonly rootedFreeRam: number;
  readonly externalRootedRam: number;
  readonly externalFreeRam: number;
  readonly availablePortPrograms: readonly string[];
  readonly hackingLevel: number;
  readonly hackableServers: readonly string[];
  readonly managedProcesses: readonly EarlyGameManagedProcess[];
  readonly deployedScripts: readonly { readonly host: string; readonly script: string }[];
  readonly currentTarget: string | null;
  readonly scriptRam: readonly EarlyGameScriptRamCost[];
  readonly normalRuntimeAvailable: boolean;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
}

export interface EarlyGameRuntimeProfile {
  readonly id: EarlyGameProfileId;
  readonly order: number;
  readonly requiredCapabilities: readonly string[];
  readonly minimumHomeRam: number;
  readonly minimumExternalRam: number;
  readonly workerKind: EarlyGameWorkerKind | null;
  readonly workerScript: string | null;
  readonly targetMode: TargetGoal;
  readonly homeReserve: number;
  readonly minimumTargetImprovementRatio: number;
  readonly redeployRamChangeRatio: number;
  readonly allowNormalManagers: boolean;
  readonly enableStrategicRuntime: boolean;
  readonly nextProfile: EarlyGameProfileId | null;
  readonly explanation: string;
}

export type EarlyGameProfileResolutionStatus =
  | "selected"
  | "normal-runtime"
  | "blocked"
  | "ambiguous"
  | "invalid"
  | "failed";

export interface EarlyGameProfileCandidate {
  readonly profile: EarlyGameRuntimeProfile;
  readonly satisfied: boolean;
  readonly missingCapabilities: readonly string[];
  readonly blockers: readonly string[];
}

export interface EarlyGameRuntimeProfileResolution {
  readonly status: EarlyGameProfileResolutionStatus;
  readonly selectedProfile: EarlyGameRuntimeProfile | null;
  readonly candidates: readonly EarlyGameProfileCandidate[];
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
  readonly explanation: string;
}

export interface EarlyGameTargetCandidate {
  readonly server: string;
  readonly mode: TargetGoal;
  readonly moneyScore: number;
  readonly xpScore: number;
  readonly balancedScore: number;
  readonly selectedMetric: number;
  readonly explanation: string;
}

export interface EarlyGameTargetExclusion {
  readonly server: string;
  readonly reason: string;
}

export interface EarlyGameTargetResult {
  readonly mode: TargetGoal;
  readonly currentTarget: string | null;
  readonly selectedTarget: string | null;
  readonly bestTarget: string | null;
  readonly keptCurrentTarget: boolean;
  readonly improvementRatio: number | null;
  readonly candidates: readonly EarlyGameTargetCandidate[];
  readonly exclusions: readonly EarlyGameTargetExclusion[];
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
  readonly explanation: string;
}

export interface EarlyGameHostAllocation {
  readonly host: string;
  readonly maxRam: number;
  readonly usedRam: number;
  readonly reserve: number;
  readonly availableRam: number;
  readonly threads: number;
  readonly reason: string;
}

export interface EarlyGameSkippedHost {
  readonly host: string;
  readonly reason: string;
}

export interface EarlyGameProcessAction {
  readonly host: string;
  readonly pid: number | null;
  readonly script: string;
  readonly threads: number;
  readonly args: readonly (string | number | boolean)[];
  readonly reason: string;
}

export interface EarlyGameDeploymentPlan {
  readonly id: string;
  readonly observationId: string;
  readonly profileId: EarlyGameProfileId;
  readonly targetMode: TargetGoal;
  readonly target: string | null;
  readonly workerScript: string | null;
  readonly workerArgs: readonly (string | number | boolean)[];
  readonly eligibleHosts: readonly EarlyGameHostAllocation[];
  readonly skippedHosts: readonly EarlyGameSkippedHost[];
  readonly totalThreads: number;
  readonly homeReserve: number;
  readonly processesKept: readonly EarlyGameManagedProcess[];
  readonly processesToStop: readonly EarlyGameProcessAction[];
  readonly deploymentsRequired: readonly { readonly host: string; readonly script: string; readonly reason: string }[];
  readonly launchesRequired: readonly EarlyGameProcessAction[];
  readonly fingerprint: string;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
  readonly explanation: string;
}

export type EarlyGameRuntimeCycleStatus =
  | "progressed"
  | "stable"
  | "waiting"
  | "blocked"
  | "normal-runtime-reached"
  | "invalid"
  | "failed";

export interface EarlyGameExecutionResult {
  readonly stopped: number;
  readonly deployed: number;
  readonly launched: number;
  readonly failed: number;
  readonly dryRun: boolean;
  readonly messages: readonly string[];
}

export interface EarlyGameRuntimeCycleResult {
  readonly id: string;
  readonly status: EarlyGameRuntimeCycleStatus;
  readonly observation: EarlyGameCapabilityObservation;
  readonly profileResolution: EarlyGameRuntimeProfileResolution;
  readonly targetResult: EarlyGameTargetResult | null;
  readonly deploymentPlan: EarlyGameDeploymentPlan | null;
  readonly executionResult: EarlyGameExecutionResult | null;
  readonly rootedCount: number;
  readonly warnings: readonly string[];
  readonly errors: readonly string[];
  readonly explanation: string;
}

export interface EarlyGameRuntimeConfiguration {
  readonly enabled: boolean;
  readonly homeReserve: number;
  readonly managedMarker: string;
  readonly managedScripts: readonly string[];
  readonly profiles: readonly EarlyGameRuntimeProfile[];
  readonly dryRun: boolean;
}

export function createDefaultEarlyGameRuntimeConfiguration(
  overrides: Partial<EarlyGameRuntimeConfiguration> = {}
): EarlyGameRuntimeConfiguration {
  const managedScripts = Object.freeze([...(overrides.managedScripts ?? ["loop.js", "farm-xp.js"])]);
  const profiles = Object.freeze([...(overrides.profiles ?? createDefaultEarlyGameRuntimeProfiles(overrides.homeReserve ?? 16))]);

  return Object.freeze({
    enabled: true,
    homeReserve: 16,
    managedMarker: "--baf-early-game-managed",
    dryRun: false,
    ...overrides,
    managedScripts,
    profiles,
  });
}

export function createDefaultEarlyGameRuntimeProfiles(homeReserve: number): readonly EarlyGameRuntimeProfile[] {
  return Object.freeze([
    profile({
      id: "minimal",
      order: 10,
      minimumHomeRam: 8,
      minimumExternalRam: 0,
      workerKind: "xp-lightweight",
      workerScript: "farm-xp.js",
      targetMode: "xp",
      homeReserve,
      minimumTargetImprovementRatio: 0.25,
      redeployRamChangeRatio: 0.2,
      allowNormalManagers: false,
      enableStrategicRuntime: false,
      nextProfile: "distributed-lightweight",
      explanation: "Use the lightest XP worker after Bootstrap handoff.",
    }),
    profile({
      id: "distributed-lightweight",
      order: 20,
      minimumHomeRam: 16,
      minimumExternalRam: 2,
      workerKind: "xp-lightweight",
      workerScript: "farm-xp.js",
      targetMode: "xp",
      homeReserve,
      minimumTargetImprovementRatio: 0.2,
      redeployRamChangeRatio: 0.15,
      allowNormalManagers: false,
      enableStrategicRuntime: false,
      nextProfile: "tactical-ready",
      explanation: "Distribute lightweight XP workers on all rooted hosts.",
    }),
    profile({
      id: "tactical-ready",
      order: 30,
      minimumHomeRam: 32,
      minimumExternalRam: 8,
      workerKind: "money-lightweight",
      workerScript: "loop.js",
      targetMode: "balanced",
      homeReserve,
      minimumTargetImprovementRatio: 0.15,
      redeployRamChangeRatio: 0.1,
      allowNormalManagers: true,
      enableStrategicRuntime: false,
      nextProfile: "normal-runtime",
      explanation: "Use a balanced lightweight loop while normal managers become affordable.",
    }),
    profile({
      id: "normal-runtime",
      order: 40,
      minimumHomeRam: 32,
      minimumExternalRam: 8,
      workerKind: null,
      workerScript: null,
      targetMode: "balanced",
      homeReserve,
      minimumTargetImprovementRatio: 0,
      redeployRamChangeRatio: 0,
      allowNormalManagers: true,
      enableStrategicRuntime: true,
      nextProfile: null,
      explanation: "Normal tactical managers are affordable from combined Home and rooted external RAM; early-game coordinator abstains.",
    }),
  ]);
}

function profile(input: Omit<EarlyGameRuntimeProfile, "requiredCapabilities"> & { readonly requiredCapabilities?: readonly string[] }): EarlyGameRuntimeProfile {
  return Object.freeze({
    requiredCapabilities: Object.freeze(input.requiredCapabilities ?? []),
    ...input,
  });
}
