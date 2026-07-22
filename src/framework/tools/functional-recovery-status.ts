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
  const running = measure(ns, reserve);

  ns.tprint(`[RECOVERY][RAM] autopilot=${formatRam(ns.getScriptRam("autopilot-v2.js", "home"))} accessCapacity=${formatRam(ns.getScriptRam("access-capacity-runtime.js", "home"))} access=${formatRam(ns.getScriptRam("access-runtime.js", "home"))} progression=${formatRam(ns.getScriptRam("progression-runtime.js", "home"))} strategic=${formatRam(ns.getScriptRam("strategic-runtime.js", "home"))}`);
  ns.tprint(`[RECOVERY][SLICE] Slice 2 - Access and Root Expansion (implemented; live validation pending)`);
  ns.tprint(`[RECOVERY][RAM] budget=${formatRam(capabilities.availableRootedRam)} planned=${formatRam(money.ramRequirement + xp.ramRequirement)} actual=${formatRam(running.ram)} eligibleHosts=${capabilities.eligibleHosts.length} activeHosts=${running.hosts}`);
  ns.tprint(`[RECOVERY][THREADS] planned-minimum=${plannedMinimumThreads(ns, money, xp)} active=${running.threads} moneyRate=${running.moneyPerSecond.toFixed(2)}/s xpRate=${running.xpPerSecond.toFixed(4)}/s`);
  for (const capability of capabilities.capabilities) {
    ns.tprint(`[RECOVERY][CAPABILITY] ${capability.id} status=${capability.status} cost=${capability.measuredRamCost === null ? "unknown" : formatRam(capability.measuredRamCost)} missing=${capability.missingPrerequisites.join(";") || "none"} | ${capability.reason}`);
  }
  ns.tprint(`[RECOVERY][MONEY] target=${money.target ?? "none"} mode=${money.executionMode ?? "none"} prepare=${money.preparationRequired} ram=${formatRam(money.ramRequirement)} expected=${money.expectedMoneyPerSecond.toFixed(2)}/s`);
  ns.tprint(`[RECOVERY][XP] target=${xp.target ?? "none"} mode=${xp.executionMode ?? "none"} ram=${formatRam(xp.ramRequirement)} expected=${xp.expectedXpPerSecond.toFixed(4)}/s`);
  ns.tprint(`[RECOVERY][MODE] requested=${money.executionMode ?? "none"} active=${running.activeModes.join(",") || "none"}`);
  for (const host of running.details) {
    ns.tprint(`[RECOVERY][HOST] ${host.host} max=${formatRam(host.maxRam)} used=${formatRam(host.usedRam)} free=${formatRam(host.freeRam)} reserve=${formatRam(host.reserve)} threads=${host.threads} scripts=${host.scripts.join(",") || "none"}`);
  }
  for (const host of capabilities.hosts.filter((entry) => !entry.eligible)) {
    ns.tprint(`[RECOVERY][HOST-EXCLUDED] ${host.host} ${host.reason}`);
  }
  for (const exclusion of money.exclusions.slice(0, 5)) {
    ns.tprint(`[RECOVERY][TARGET-EXCLUDED] ${exclusion.target} ${exclusion.reason}`);
  }
}

function measure(ns: NS, homeReserve: number): {
  ram: number;
  threads: number;
  hosts: number;
  moneyPerSecond: number;
  xpPerSecond: number;
  activeModes: readonly string[];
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
  let moneyPerSecond = 0;
  let xpPerSecond = 0;
  const activeModes = new Set<string>();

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
    for (const process of processes) {
      const running = ns.getRunningScript(process.pid, host);
      if (running && running.onlineRunningTime > 0) {
        moneyPerSecond += running.onlineMoneyMade / running.onlineRunningTime;
        xpPerSecond += running.onlineExpGained / running.onlineRunningTime;
      }
      activeModes.add(modeForScript(process.filename, process.args));
    }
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
      reserve: host === "home" ? homeReserve : 0,
      threads: hostThreads,
      scripts: Object.freeze([...new Set(processes.map((process) => `${process.filename}:${String(process.args[0] ?? "")}`))].sort()),
    }));
  }
  return {
    ram,
    threads,
    hosts,
    moneyPerSecond,
    xpPerSecond,
    activeModes: Object.freeze([...activeModes].sort()),
    details: Object.freeze(details),
  };
}

function plannedMinimumThreads(
  ns: NS,
  money: ReturnType<typeof selectTargetExecutionDecision>,
  xp: ReturnType<typeof selectTargetExecutionDecision>
): number {
  return minimumThreads(ns, money.executionMode, money.ramRequirement) +
    minimumThreads(ns, xp.executionMode, xp.ramRequirement);
}

function minimumThreads(ns: NS, mode: string | null, ram: number): number {
  const script = mode === "lightweight-fallback" ? "loop.js"
    : mode === "money-engine" ? "farm.js"
      : mode === "xp-engine" ? "farm-xp.js"
        : mode === "prepare" ? "weaken-once.js"
          : "hack-once.js";
  const scriptRam = ns.getScriptRam(script, "home");
  return scriptRam > 0 ? Math.floor(ram / scriptRam) : 0;
}

function modeForScript(script: string, args: readonly (string | number | boolean)[]): string {
  if (script === "loop.js") return "lightweight-fallback";
  if (script === "farm.js") return "money-engine";
  if (script === "farm-xp.js") return "xp-engine";
  if (script === "hack-once.js") return "batch";
  if ((script === "grow-once.js" || script === "weaken-once.js") && Number(args[1] ?? 0) > 0) return "batch";
  if (script === "grow-once.js" || script === "weaken-once.js") return "prepare";
  return script;
}

function parseNumber(value: string | number | boolean | undefined): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function formatRam(value: number): string {
  return value >= 1024 ? `${(value / 1024).toFixed(2)}TB` : `${value.toFixed(2)}GB`;
}
