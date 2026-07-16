import type { NS } from "@ns";
import { observeRuntimeCapabilities } from "../context/runtime-capability";
import { selectTargetExecutionDecision } from "../decision/target-execution-decision";

const MANAGED_SCRIPTS = [
  "loop.js",
  "farm.js",
  "farm-xp.js",
  "hack-once.js",
  "grow-once.js",
  "weaken-once.js",
];

export async function main(ns: NS): Promise<void> {
  const reserve = parseNumber(ns.args[0]) ?? 32;
  const capabilities = observeRuntimeCapabilities(ns, {
    homeReservedRam: reserve,
    reclaimableScripts: MANAGED_SCRIPTS,
  });
  const money = selectTargetExecutionDecision(ns, {
    purpose: "money",
    availableRam: capabilities.availableRootedRam,
    capabilities,
  });
  const xp = selectTargetExecutionDecision(ns, {
    purpose: "xp",
    availableRam: capabilities.availableRootedRam,
    capabilities,
  });
  const running = measure(ns);

  ns.tprint(`[RECOVERY][RAM] autopilot=${formatRam(ns.getScriptRam("autopilot-v2.js", "home"))} progression=${formatRam(ns.getScriptRam("progression-runtime.js", "home"))} strategic=${formatRam(ns.getScriptRam("strategic-runtime.js", "home"))}`);
  ns.tprint(`[RECOVERY][RAM] availableRooted=${formatRam(capabilities.availableRootedRam)} eligibleHosts=${capabilities.eligibleHosts.length} running=${formatRam(running.ram)} usedHosts=${running.hosts} runningThreads=${running.threads}`);
  for (const capability of capabilities.capabilities) {
    ns.tprint(`[RECOVERY][CAPABILITY] ${capability.id} status=${capability.status} cost=${capability.measuredRamCost === null ? "unknown" : formatRam(capability.measuredRamCost)} missing=${capability.missingPrerequisites.join(";") || "none"} | ${capability.reason}`);
  }
  ns.tprint(`[RECOVERY][MONEY] target=${money.target ?? "none"} mode=${money.executionMode ?? "none"} prepare=${money.preparationRequired} ram=${formatRam(money.ramRequirement)} expected=${money.expectedMoneyPerSecond.toFixed(2)}/s`);
  ns.tprint(`[RECOVERY][XP] target=${xp.target ?? "none"} mode=${xp.executionMode ?? "none"} ram=${formatRam(xp.ramRequirement)} expected=${xp.expectedXpPerSecond.toFixed(4)}/s`);
  for (const host of running.details) {
    ns.tprint(`[RECOVERY][HOST] ${host.host} max=${formatRam(host.maxRam)} used=${formatRam(host.usedRam)} free=${formatRam(host.freeRam)} reserve=${formatRam(host.reserve)} threads=${host.threads} scripts=${host.scripts.join(",") || "none"}`);
  }
}

function measure(ns: NS): {
  ram: number;
  threads: number;
  hosts: number;
  details: readonly {
    host: string;
    maxRam: number;
    usedRam: number;
    freeRam: number;
    reserve: number;
    threads: number;
    scripts: readonly string[];
  }[];
} {
  const visited = new Set<string>();
  const queue = ["home"];
  const details = [];
  let ram = 0;
  let threads = 0;
  let hosts = 0;

  while (queue.length > 0) {
    const host = queue.shift();
    if (!host || visited.has(host)) continue;
    visited.add(host);
    for (const neighbor of ns.scan(host)) if (!visited.has(neighbor)) queue.push(neighbor);
  }

  for (const host of [...visited].filter((entry) => ns.hasRootAccess(entry)).sort((a, b) => a.localeCompare(b))) {
    const processes = ns.ps(host).filter((process) => MANAGED_SCRIPTS.includes(process.filename));
    const hostThreads = processes.reduce((total, process) => total + process.threads, 0);
    const hostRam = processes.reduce(
      (total, process) => total + ns.getScriptRam(process.filename, host) * process.threads,
      0
    );
    if (processes.length > 0) hosts++;
    ram += hostRam;
    threads += hostThreads;
    const maxRam = ns.getServerMaxRam(host);
    const usedRam = ns.getServerUsedRam(host);
    details.push(Object.freeze({
      host,
      maxRam,
      usedRam,
      freeRam: Math.max(0, maxRam - usedRam),
      reserve: host === "home" ? 32 : 0,
      threads: hostThreads,
      scripts: Object.freeze([...new Set(processes.map((process) => `${process.filename}:${String(process.args[0] ?? "")}`))].sort()),
    }));
  }
  return { ram, threads, hosts, details: Object.freeze(details) };
}

function parseNumber(value: string | number | boolean | undefined): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function formatRam(value: number): string {
  return value >= 1024 ? `${(value / 1024).toFixed(2)}TB` : `${value.toFixed(2)}GB`;
}
