import type { NS, ProcessInfo } from "@ns";
import type {
  BootstrapCapabilityId,
  BootstrapCapabilityObservation,
  BootstrapConfiguration,
  BootstrapFactStatus,
  BootstrapIssue,
  BootstrapManagedProcess,
  BootstrapObservation,
  BootstrapProcessObservation,
  BootstrapProgramObservation,
  BootstrapScriptObservation,
  BootstrapServerObservation,
} from "./bootstrap-model.js";

const PORT_PROGRAMS = Object.freeze([
  "BruteSSH.exe",
  "FTPCrack.exe",
  "relaySMTP.exe",
  "HTTPWorm.exe",
  "SQLInject.exe",
]);

export interface BootstrapObservationSource {
  observe(): BootstrapObservation;
}

export class BootstrapObserver implements BootstrapObservationSource {
  constructor(
    private readonly ns: NS,
    private readonly configuration: BootstrapConfiguration,
    private readonly now: () => number = () => Date.now()
  ) {}

  observe(): BootstrapObservation {
    const errors: BootstrapIssue[] = [];
    const warnings: BootstrapIssue[] = [];
    const observedAt = this.now();
    const homeMaxRam = readNumber(
      () => this.ns.getServerMaxRam("home"),
      "home-max-ram-failed",
      "Could not observe Home maximum RAM.",
      errors
    );
    const homeUsedRam = readNumber(
      () => this.ns.getServerUsedRam("home"),
      "home-used-ram-failed",
      "Could not observe Home used RAM.",
      errors
    );
    const homeFreeRam = homeMaxRam !== null && homeUsedRam !== null
      ? Math.max(0, homeMaxRam - homeUsedRam)
      : null;
    const discoveredServers = discoverNetwork(this.ns, errors);
    const portPrograms = observePortPrograms(this.ns, errors);
    const availablePortPrograms = portPrograms.every((program) => program.status !== "unknown" && program.status !== "failed")
      ? Object.freeze(portPrograms
        .filter((program) => program.status === "available")
        .map((program) => program.file))
      : null;
    const processObservation = observeProcesses(
      this.ns,
      discoveredServers,
      this.configuration,
      errors
    );
    const bootstrapProcess = observeBootstrapProcess(this.ns, errors);
    const servers = observeServers(
      this.ns,
      discoveredServers,
      processObservation.allProcesses,
      this.configuration,
      errors
    );
    const rootedServers = servers && servers.every((server) => server.rooted !== null)
      ? Object.freeze(servers.filter((server) => server.rooted).map((server) => server.hostname))
      : null;
    const scriptRam = Object.freeze(this.configuration.measuredScripts
      .map((script) => observeScript(this.ns, script, "home", errors))
      .sort((a, b) => a.script.localeCompare(b.script)));
    const autopilotDependencies = Object.freeze(this.configuration.autopilotDependencies
      .map((script) => observeScript(this.ns, script, "home", errors))
      .sort((a, b) => a.script.localeCompare(b.script)));
    const capabilities = buildCapabilities({
      configuration: this.configuration,
      discoveredServers,
      servers,
      availablePortPrograms,
      managedProcesses: processObservation.managedProcesses,
      bootstrapProcess,
      allProcesses: processObservation.allProcesses,
      scriptRam,
      autopilotDependencies,
      homeFreeRam,
    });

    if (homeFreeRam !== null && homeFreeRam < this.configuration.homeReserve) {
      warnings.push(issue(
        "home-reserve-exceeds-free-ram",
        `Home free RAM ${homeFreeRam} is below configured reserve ${this.configuration.homeReserve}.`,
        "home"
      ));
    }

    return Object.freeze({
      observedAt,
      homeMaxRam,
      homeUsedRam,
      homeFreeRam,
      configuredHomeReserve: this.configuration.homeReserve,
      discoveredServers,
      rootedServers,
      servers,
      portPrograms,
      availablePortPrograms,
      bootstrapProcess,
      managedProcesses: processObservation.managedProcesses,
      scriptRam,
      autopilotDependencies,
      capabilities,
      warnings: Object.freeze(sortIssues(warnings)),
      errors: Object.freeze(sortIssues(errors)),
    });
  }
}

interface ProcessObservation {
  readonly allProcesses: readonly Readonly<{ host: string; process: ProcessInfo }>[] | null;
  readonly managedProcesses: readonly BootstrapManagedProcess[] | null;
}

function observeBootstrapProcess(
  ns: NS,
  errors: BootstrapIssue[]
): BootstrapProcessObservation | null {
  try {
    const running = ns.self();
    const ramUsage = Number.isFinite(running.ramUsage) && running.ramUsage > 0
      ? running.ramUsage * running.threads
      : null;
    return Object.freeze({
      pid: running.pid,
      host: running.server,
      filename: running.filename,
      threads: running.threads,
      ramUsage,
    });
  } catch (error) {
    errors.push(issue(
      "bootstrap-process-observation-failed",
      `Could not observe the running Bootstrap process: ${errorMessage(error)}.`
    ));
    return null;
  }
}

function discoverNetwork(ns: NS, errors: BootstrapIssue[]): readonly string[] | null {
  const visited = new Set<string>();
  const queue = ["home"];

  try {
    while (queue.length > 0) {
      const host = queue.shift();
      if (!host || visited.has(host)) continue;
      visited.add(host);
      const neighbors = [...ns.scan(host)].sort((a, b) => a.localeCompare(b));
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) queue.push(neighbor);
      }
    }
    return Object.freeze([...visited].sort((a, b) => a.localeCompare(b)));
  } catch (error) {
    errors.push(issue(
      "network-discovery-failed",
      `Network discovery failed: ${errorMessage(error)}.`
    ));
    return null;
  }
}

function observePortPrograms(ns: NS, errors: BootstrapIssue[]): readonly BootstrapProgramObservation[] {
  return Object.freeze(PORT_PROGRAMS.map((file): BootstrapProgramObservation => {
    try {
      const available = ns.fileExists(file, "home");
      return Object.freeze({
        file,
        status: available ? "available" : "unavailable",
        explanation: available ? `${file} is available.` : `${file} is not available.`,
      });
    } catch (error) {
      const message = `Could not observe ${file}: ${errorMessage(error)}.`;
      errors.push(issue("port-program-observation-failed", message, file));
      return Object.freeze({ file, status: "failed", explanation: message });
    }
  }));
}

function observeProcesses(
  ns: NS,
  discoveredServers: readonly string[] | null,
  configuration: BootstrapConfiguration,
  errors: BootstrapIssue[]
): ProcessObservation {
  if (!discoveredServers) {
    return { allProcesses: null, managedProcesses: null };
  }

  const allProcesses: Array<Readonly<{ host: string; process: ProcessInfo }>> = [];
  try {
    for (const host of discoveredServers) {
      if (!ns.hasRootAccess(host)) continue;
      for (const process of ns.ps(host)) {
        allProcesses.push(Object.freeze({ host, process }));
      }
    }
  } catch (error) {
    errors.push(issue(
      "process-observation-failed",
      `Could not observe running processes: ${errorMessage(error)}.`
    ));
    return { allProcesses: null, managedProcesses: null };
  }

  allProcesses.sort(compareObservedProcesses);
  const managedProcesses = allProcesses
    .filter(({ process }) => process.args.some((argument) => String(argument) === configuration.managedProcessMarker))
    .map(({ host, process }): BootstrapManagedProcess => {
      const scriptRam = readScriptRamWithoutIssue(ns, process.filename, host);
      return Object.freeze({
        pid: process.pid,
        host,
        filename: process.filename,
        threads: process.threads,
        args: Object.freeze(process.args.map(normalizeArgument)),
        ramUsage: scriptRam === null ? null : scriptRam * process.threads,
      });
    });

  return {
    allProcesses: Object.freeze(allProcesses),
    managedProcesses: Object.freeze(managedProcesses),
  };
}

function observeServers(
  ns: NS,
  discoveredServers: readonly string[] | null,
  allProcesses: readonly Readonly<{ host: string; process: ProcessInfo }>[] | null,
  configuration: BootstrapConfiguration,
  errors: BootstrapIssue[]
): readonly BootstrapServerObservation[] | null {
  if (!discoveredServers) return null;

  return Object.freeze(discoveredServers.map((hostname): BootstrapServerObservation => {
    const rooted = readBoolean(
      () => ns.hasRootAccess(hostname),
      "root-observation-failed",
      `Could not observe root access for ${hostname}.`,
      errors,
      hostname
    );
    const requiredPorts = readNumber(
      () => ns.getServerNumPortsRequired(hostname),
      "port-requirement-observation-failed",
      `Could not observe required ports for ${hostname}.`,
      errors,
      hostname
    );
    const maxRam = readNumber(
      () => ns.getServerMaxRam(hostname),
      "server-max-ram-observation-failed",
      `Could not observe maximum RAM for ${hostname}.`,
      errors,
      hostname
    );
    const usedRam = readNumber(
      () => ns.getServerUsedRam(hostname),
      "server-used-ram-observation-failed",
      `Could not observe used RAM for ${hostname}.`,
      errors,
      hostname
    );
    const freeRam = maxRam !== null && usedRam !== null
      ? Math.max(0, maxRam - usedRam)
      : null;
    const lightweightWorkerDeployed = readBoolean(
      () => ns.fileExists(configuration.lightweightWorkerScript, hostname),
      "worker-deployment-observation-failed",
      `Could not observe worker deployment on ${hostname}.`,
      errors,
      hostname
    );
    const lightweightWorkerActive = allProcesses === null
      ? null
      : allProcesses.some(({ host, process }) =>
        host === hostname
        && process.filename === configuration.lightweightWorkerScript
        && process.args.some((argument) => String(argument) === configuration.managedProcessMarker)
      );

    return Object.freeze({
      hostname,
      rooted,
      requiredPorts,
      maxRam,
      usedRam,
      freeRam,
      lightweightWorkerDeployed,
      lightweightWorkerActive,
    });
  }).sort((a, b) => a.hostname.localeCompare(b.hostname)));
}

function observeScript(
  ns: NS,
  script: string,
  host: string,
  errors: BootstrapIssue[]
): BootstrapScriptObservation {
  try {
    if (!ns.fileExists(script, host)) {
      return Object.freeze({
        script,
        host,
        status: "unavailable",
        ram: null,
        explanation: `${script} is not available on ${host}.`,
      });
    }
    const ram = ns.getScriptRam(script, host);
    if (!Number.isFinite(ram) || ram <= 0) {
      return Object.freeze({
        script,
        host,
        status: "unknown",
        ram: null,
        explanation: `${script} exists but its RAM cost is unknown.`,
      });
    }
    return Object.freeze({
      script,
      host,
      status: "available",
      ram,
      explanation: `${script} requires ${ram} GB on ${host}.`,
    });
  } catch (error) {
    const message = `Could not observe ${script} on ${host}: ${errorMessage(error)}.`;
    errors.push(issue("script-observation-failed", message, script));
    return Object.freeze({ script, host, status: "failed", ram: null, explanation: message });
  }
}

interface CapabilityInput {
  readonly configuration: BootstrapConfiguration;
  readonly discoveredServers: readonly string[] | null;
  readonly servers: readonly BootstrapServerObservation[] | null;
  readonly availablePortPrograms: readonly string[] | null;
  readonly bootstrapProcess: BootstrapProcessObservation | null;
  readonly managedProcesses: readonly BootstrapManagedProcess[] | null;
  readonly allProcesses: readonly Readonly<{ host: string; process: ProcessInfo }>[] | null;
  readonly scriptRam: readonly BootstrapScriptObservation[];
  readonly autopilotDependencies: readonly BootstrapScriptObservation[];
  readonly homeFreeRam: number | null;
}

function buildCapabilities(input: CapabilityInput): readonly BootstrapCapabilityObservation[] {
  const capabilities = new Map<BootstrapCapabilityId, BootstrapCapabilityObservation>();
  const set = (capability: BootstrapCapabilityId, status: BootstrapFactStatus, explanation: string): void => {
    capabilities.set(capability, Object.freeze({ capability, status, explanation }));
  };

  set(
    "network-discovery-available",
    input.discoveredServers ? "available" : "failed",
    input.discoveredServers
      ? `Discovered ${input.discoveredServers.length} server(s).`
      : "Network discovery failed."
  );
  const rootFactsKnown = input.servers !== null
    && input.servers.every((server) => server.rooted !== null && server.requiredPorts !== null);
  set(
    "root-engine-available",
    rootFactsKnown ? "available" : "unknown",
    rootFactsKnown ? "Root eligibility facts are observable." : "Root eligibility facts are incomplete."
  );
  set(
    "port-opener-available",
    input.availablePortPrograms === null
      ? "unknown"
      : input.availablePortPrograms.length > 0 ? "available" : "unavailable",
    input.availablePortPrograms === null
      ? "Port-opening program availability is incomplete."
      : `${input.availablePortPrograms.length} port-opening program(s) are available.`
  );
  const networkComplete = calculateNetworkExpansionComplete(input.servers, input.availablePortPrograms);
  set(
    "network-expansion-complete",
    networkComplete,
    networkComplete === "available"
      ? "Every currently rootable discovered server already has root access."
      : networkComplete === "unavailable"
        ? "At least one currently rootable server still lacks root access."
        : "Network expansion completeness is unknown."
  );

  const workerScript = findScript(input.scriptRam, input.configuration.lightweightWorkerScript);
  const workerRam = workerScript?.ram ?? null;
  const inactiveWorkerLaunchable = workerRam !== null && input.servers !== null
    ? input.servers.some((server) =>
      server.rooted === true
      && server.lightweightWorkerActive === false
      && workerRamBudget(server.hostname, server.freeRam, input.configuration) >= workerRam
    )
    : null;
  set(
    "lightweight-worker-launchable",
    inactiveWorkerLaunchable === null ? "unknown" : inactiveWorkerLaunchable ? "available" : "unavailable",
    inactiveWorkerLaunchable === null
      ? "Lightweight worker RAM or server capacity is unknown."
      : inactiveWorkerLaunchable
        ? `At least one inactive rooted server can launch ${input.configuration.lightweightWorkerScript}.`
        : `No inactive rooted server currently has enough RAM for ${input.configuration.lightweightWorkerScript}.`
  );
  const workerActive = input.servers === null
    ? null
    : input.servers.some((server) => server.lightweightWorkerActive === true);
  set(
    "lightweight-worker-active",
    workerActive === null ? "unknown" : workerActive ? "available" : "unavailable",
    workerActive === null
      ? "Lightweight worker process state is unknown."
      : workerActive ? "A Bootstrap-managed lightweight worker is active." : "No Bootstrap-managed lightweight worker is active."
  );

  const autopilot = findScript(input.scriptRam, input.configuration.autopilotScript);
  set(
    "full-autopilot-script-available",
    autopilot?.status ?? "unknown",
    autopilot?.explanation ?? "Full Autopilot script observation is missing."
  );
  const dependencyStatus = aggregateScriptAvailability(input.autopilotDependencies);
  set(
    "full-autopilot-dependencies-available",
    dependencyStatus,
    dependencyStatus === "available"
      ? `All ${input.autopilotDependencies.length} configured Autopilot dependencies are available.`
      : "At least one configured Autopilot dependency is missing or unknown."
  );
  const reclaimableHomeRam = input.managedProcesses === null
    ? null
    : sumKnownRam(input.managedProcesses.filter((process) => process.host === "home"));
  const bootstrapRam = input.bootstrapProcess?.host === "home"
    ? input.bootstrapProcess.ramUsage
    : null;
  const availableAfterCleanup = input.homeFreeRam !== null && reclaimableHomeRam !== null && bootstrapRam !== null
    ? input.homeFreeRam + reclaimableHomeRam + bootstrapRam - input.configuration.homeReserve
    : null;
  const autopilotRamAvailable = autopilot?.ram !== null && autopilot?.ram !== undefined && availableAfterCleanup !== null
    ? availableAfterCleanup >= autopilot.ram
    : null;
  set(
    "full-autopilot-ram-available",
    autopilotRamAvailable === null ? "unknown" : autopilotRamAvailable ? "available" : "unavailable",
    autopilotRamAvailable === null
      ? "Autopilot RAM or reclaimable Home RAM is unknown."
      : autopilotRamAvailable
        ? `Autopilot fits after cleanup and atomic Bootstrap replacement while preserving ${input.configuration.homeReserve} GB.`
        : `Autopilot does not fit after cleanup and atomic Bootstrap replacement while preserving ${input.configuration.homeReserve} GB.`
  );
  const autopilotActive = input.allProcesses === null
    ? null
    : input.allProcesses.some(({ process }) => process.filename === input.configuration.autopilotScript);
  set(
    "full-autopilot-active",
    autopilotActive === null ? "unknown" : autopilotActive ? "available" : "unavailable",
    autopilotActive === null
      ? "Autopilot process state is unknown."
      : autopilotActive ? "The full Autopilot is already active." : "The full Autopilot is not active."
  );
  set(
    "handoff-cleanup-ready",
    input.managedProcesses === null ? "unknown" : "available",
    input.managedProcesses === null
      ? "Bootstrap-managed process identities are unknown."
      : `${input.managedProcesses.length} Bootstrap-managed process(es) are identified for cleanup.`
  );
  const lightweightComplete = autopilotRamAvailable === true
    || autopilotActive === true
    || (workerActive === true && inactiveWorkerLaunchable === false);
  const lightweightStatus = lightweightComplete
    ? "available"
    : workerActive === null || inactiveWorkerLaunchable === null
      ? "unknown"
      : "unavailable";
  set(
    "lightweight-execution-complete",
    lightweightStatus,
    lightweightComplete
      ? "Lightweight execution is saturated for currently launchable inactive hosts or no longer needed because Autopilot RAM is ready."
      : "Lightweight execution can still launch on at least one rooted inactive host."
  );

  return Object.freeze([...capabilities.values()]
    .sort((a, b) => a.capability.localeCompare(b.capability)));
}

function workerRamBudget(
  hostname: string,
  freeRam: number | null,
  configuration: BootstrapConfiguration
): number {
  if (freeRam === null) {
    return 0;
  }

  return hostname === "home"
    ? Math.max(0, freeRam - configuration.homeReserve)
    : freeRam;
}

function calculateNetworkExpansionComplete(
  servers: readonly BootstrapServerObservation[] | null,
  availablePrograms: readonly string[] | null
): BootstrapFactStatus {
  if (!servers || !availablePrograms) return "unknown";
  if (servers.some((server) => server.rooted === null || server.requiredPorts === null)) return "unknown";
  const rootableMissing = servers.some((server) =>
    server.hostname !== "home"
    && server.rooted === false
    && (server.requiredPorts ?? Infinity) <= availablePrograms.length
  );
  return rootableMissing ? "unavailable" : "available";
}

function aggregateScriptAvailability(
  scripts: readonly BootstrapScriptObservation[]
): BootstrapFactStatus {
  if (scripts.some((script) => script.status === "failed")) return "failed";
  if (scripts.some((script) => script.status === "unknown")) return "unknown";
  if (scripts.some((script) => script.status === "unavailable")) return "unavailable";
  return "available";
}

function findScript(
  scripts: readonly BootstrapScriptObservation[],
  script: string
): BootstrapScriptObservation | undefined {
  return scripts.find((entry) => entry.script === script);
}

function sumKnownRam(processes: readonly BootstrapManagedProcess[]): number | null {
  if (processes.some((process) => process.ramUsage === null)) return null;
  return processes.reduce((sum, process) => sum + (process.ramUsage ?? 0), 0);
}

function readScriptRamWithoutIssue(ns: NS, script: string, host: string): number | null {
  try {
    const ram = ns.getScriptRam(script, host);
    return Number.isFinite(ram) && ram > 0 ? ram : null;
  } catch {
    return null;
  }
}

function readNumber(
  read: () => number,
  code: string,
  message: string,
  errors: BootstrapIssue[],
  subject?: string
): number | null {
  try {
    const value = read();
    if (!Number.isFinite(value) || value < 0) throw new Error(`invalid numeric value ${value}`);
    return value;
  } catch (error) {
    errors.push(issue(code, `${message} ${errorMessage(error)}`, subject));
    return null;
  }
}

function readBoolean(
  read: () => boolean,
  code: string,
  message: string,
  errors: BootstrapIssue[],
  subject?: string
): boolean | null {
  try {
    return read();
  } catch (error) {
    errors.push(issue(code, `${message} ${errorMessage(error)}`, subject));
    return null;
  }
}

function normalizeArgument(argument: string | number | boolean): string | number | boolean {
  return argument;
}

function compareObservedProcesses(
  a: Readonly<{ host: string; process: ProcessInfo }>,
  b: Readonly<{ host: string; process: ProcessInfo }>
): number {
  return a.host.localeCompare(b.host)
    || a.process.filename.localeCompare(b.process.filename)
    || a.process.pid - b.process.pid;
}

function issue(code: string, message: string, subject?: string): BootstrapIssue {
  return Object.freeze({ code, message, subject });
}

function sortIssues(issues: readonly BootstrapIssue[]): BootstrapIssue[] {
  return [...issues].sort((a, b) =>
    [a.code, a.subject ?? "", a.message].join("|")
      .localeCompare([b.code, b.subject ?? "", b.message].join("|"))
  );
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
