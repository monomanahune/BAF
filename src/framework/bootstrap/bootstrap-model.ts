export type BootstrapFactStatus = "available" | "unavailable" | "unknown" | "failed";

export type BootstrapCapabilityId =
  | "network-discovery-available"
  | "root-engine-available"
  | "port-opener-available"
  | "network-expansion-complete"
  | "lightweight-worker-launchable"
  | "lightweight-worker-active"
  | "lightweight-execution-complete"
  | "full-autopilot-script-available"
  | "full-autopilot-dependencies-available"
  | "full-autopilot-ram-available"
  | "full-autopilot-active"
  | "handoff-cleanup-ready";

export interface BootstrapIssue {
  readonly code: string;
  readonly message: string;
  readonly subject?: string;
}

export interface BootstrapCapabilityObservation {
  readonly capability: BootstrapCapabilityId;
  readonly status: BootstrapFactStatus;
  readonly explanation: string;
}

export interface BootstrapProgramObservation {
  readonly file: string;
  readonly status: BootstrapFactStatus;
  readonly explanation: string;
}

export interface BootstrapScriptObservation {
  readonly script: string;
  readonly host: string;
  readonly status: BootstrapFactStatus;
  readonly ram: number | null;
  readonly explanation: string;
}

export type BootstrapArgument = string | number | boolean;

export interface BootstrapManagedProcess {
  readonly pid: number;
  readonly host: string;
  readonly filename: string;
  readonly threads: number;
  readonly args: readonly BootstrapArgument[];
  readonly ramUsage: number | null;
}

export interface BootstrapProcessObservation {
  readonly pid: number;
  readonly host: string;
  readonly filename: string;
  readonly threads: number;
  readonly ramUsage: number | null;
}

export interface BootstrapServerObservation {
  readonly hostname: string;
  readonly rooted: boolean | null;
  readonly requiredPorts: number | null;
  readonly maxRam: number | null;
  readonly usedRam: number | null;
  readonly freeRam: number | null;
  readonly lightweightWorkerDeployed: boolean | null;
  readonly lightweightWorkerActive: boolean | null;
}

export interface BootstrapObservation {
  readonly observedAt: number;
  readonly homeMaxRam: number | null;
  readonly homeUsedRam: number | null;
  readonly homeFreeRam: number | null;
  readonly configuredHomeReserve: number;
  readonly discoveredServers: readonly string[] | null;
  readonly rootedServers: readonly string[] | null;
  readonly servers: readonly BootstrapServerObservation[] | null;
  readonly portPrograms: readonly BootstrapProgramObservation[];
  readonly availablePortPrograms: readonly string[] | null;
  readonly bootstrapProcess: BootstrapProcessObservation | null;
  readonly managedProcesses: readonly BootstrapManagedProcess[] | null;
  readonly scriptRam: readonly BootstrapScriptObservation[];
  readonly autopilotDependencies: readonly BootstrapScriptObservation[];
  readonly capabilities: readonly BootstrapCapabilityObservation[];
  readonly warnings: readonly BootstrapIssue[];
  readonly errors: readonly BootstrapIssue[];
}

export interface BootstrapConfiguration {
  readonly homeReserve: number;
  readonly loopDelayMs: number;
  readonly maxObservationAgeMs: number;
  readonly bootstrapEntryScript: string;
  readonly autopilotScript: string;
  readonly autopilotArgs: readonly BootstrapArgument[];
  readonly autopilotDependencies: readonly string[];
  readonly managedProcessMarker: string;
  readonly lightweightWorkerScript: string;
  readonly lightweightWorkerTarget: string;
  readonly lightweightWorkerArgs: readonly BootstrapArgument[];
  readonly measuredScripts: readonly string[];
}

export type BootstrapOperationKind =
  | "discover-network"
  | "root-available-servers"
  | "deploy-lightweight-worker"
  | "start-lightweight-worker"
  | "stop-bootstrap-process"
  | "prepare-handoff"
  | "launch-autopilot";

export type BootstrapActionBehavior = "observe" | "mutate" | "handoff";

export interface BootstrapAction {
  readonly id: string;
  readonly kind: BootstrapOperationKind;
  readonly order: number;
  readonly target: string | null;
  readonly script: string | null;
  readonly args: readonly BootstrapArgument[];
  readonly threads: number;
  readonly processId: number | null;
  readonly requiredCapabilities: readonly BootstrapCapabilityId[];
  readonly estimatedRam: number;
  readonly expectedCapabilities: readonly BootstrapCapabilityId[];
  readonly behavior: BootstrapActionBehavior;
  readonly reason: string;
}

export interface BootstrapSkippedAction {
  readonly actionId: string;
  readonly kind: BootstrapOperationKind;
  readonly target: string | null;
  readonly estimatedRam: number;
  readonly reason: string;
}

export interface BootstrapExecutionPlan {
  readonly id: string;
  readonly observation: BootstrapObservation;
  readonly stageId: string;
  readonly homeFreeRam: number;
  readonly homeReserve: number;
  readonly spendableBootstrapRam: number;
  readonly stageRamBudget: number;
  readonly allowedRam: number;
  readonly plannedRam: number;
  readonly actions: readonly BootstrapAction[];
  readonly skippedActions: readonly BootstrapSkippedAction[];
  readonly expectedCapabilities: readonly BootstrapCapabilityId[];
  readonly warnings: readonly BootstrapIssue[];
  readonly explanation: string;
}

export type BootstrapActionResultStatus = "completed" | "skipped" | "failed";

export interface BootstrapActionResult {
  readonly action: BootstrapAction;
  readonly status: BootstrapActionResultStatus;
  readonly changedCapabilities: readonly BootstrapCapabilityId[];
  readonly message: string;
}

export type BootstrapHandoffReadinessStatus =
  | "ready"
  | "waiting"
  | "blocked"
  | "stale"
  | "invalid";

export interface BootstrapHandoff {
  readonly id: string;
  readonly createdAt: number;
  readonly sourceCycleId: string;
  readonly sourceStageId: string;
  readonly autopilotScript: string;
  readonly autopilotArgs: readonly BootstrapArgument[];
  readonly requiredRam: number;
  readonly preservedHomeReserve: number;
  readonly processesToStop: readonly BootstrapManagedProcess[];
  readonly explanation: string;
}

export interface BootstrapHandoffReadinessResult {
  readonly status: BootstrapHandoffReadinessStatus;
  readonly evaluatedAt: number;
  readonly observationAgeMs: number | null;
  readonly availableRamAfterCleanup: number | null;
  readonly requiredRam: number | null;
  readonly alreadyActive: boolean;
  readonly blockers: readonly BootstrapIssue[];
  readonly warnings: readonly BootstrapIssue[];
  readonly handoff: BootstrapHandoff | null;
  readonly explanation: string;
}

export type BootstrapHandoffExecutionStatus =
  | "completed"
  | "already-active"
  | "blocked"
  | "launch-failed";

export interface BootstrapHandoffExecutionResult {
  readonly status: BootstrapHandoffExecutionStatus;
  readonly handoff: BootstrapHandoff;
  readonly stoppedProcessIds: readonly number[];
  readonly autopilotPid: number | null;
  readonly errors: readonly BootstrapIssue[];
  readonly explanation: string;
}

export type BootstrapCycleStatus =
  | "progressed"
  | "waiting"
  | "blocked"
  | "handoff-ready"
  | "handoff-completed"
  | "invalid"
  | "failed";
