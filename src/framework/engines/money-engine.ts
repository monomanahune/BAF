import type { NS } from "@ns";
import type { ExecutionRequest } from "../core/execution-request";
import { executeRequest } from "../core/execution-engine";
import type { RamBudget } from "../scheduler/ram-allocator";
import { createRamBudget, getRamBudgetTotal } from "../scheduler/ram-allocator";

export interface MoneyEngineOptions {
  readonly target: string;
  readonly ramBudget: RamBudget;
  readonly homeReservedRam: number;
}

export interface MoneyEngineResult {
  readonly plannedRam: number;
  readonly launchedRam: number;
  readonly plannedThreads: number;
  readonly launchedThreads: number;
  readonly plannedHosts: readonly string[];
  readonly activeHosts: readonly string[];
  readonly failedHosts: readonly { readonly host: string; readonly reason: string }[];
  readonly success: boolean;
  readonly explanation: string;
}

const ROLE_RATIOS = Object.freeze([
  { role: "hack", ratio: 0.15, priority: 90 },
  { role: "grow", ratio: 0.50, priority: 80 },
  { role: "weaken", ratio: 0.35, priority: 100 },
] as const);

export async function runMoneyEngine(
  ns: NS,
  options: MoneyEngineOptions
): Promise<MoneyEngineResult> {
  const script = "farm.js";
  const scriptRam = ns.getScriptRam(script, "home");
  const totalRam = getRamBudgetTotal(options.ramBudget);

  if (scriptRam <= 0 || totalRam < scriptRam * ROLE_RATIOS.length) {
    return freezeResult({
      plannedRam: 0,
      launchedRam: 0,
      plannedThreads: 0,
      launchedThreads: 0,
      plannedHosts: Object.freeze([]),
      activeHosts: Object.freeze([]),
      failedHosts: Object.freeze([]),
      success: false,
      explanation: "Normal money engine is not affordable.",
    });
  }

  const totalThreads = Math.floor(totalRam / scriptRam);
  const requests = buildRequests(script, options.target, totalThreads);
  const budget = createRamBudget(options.ramBudget.slices);
  let launchedThreads = 0;
  let plannedThreads = 0;
  let plannedRam = 0;
  const plannedHosts = new Set<string>();
  const activeHosts = new Set<string>();
  const failedHosts: { host: string; reason: string }[] = [];

  for (const request of requests) {
    const result = await executeRequest(ns, request, {
      homeReservedRam: options.homeReservedRam,
      ramBudget: budget,
    });
    launchedThreads += result.launchedThreads;
    plannedThreads += result.plannedThreads;
    plannedRam += result.plannedRam;
    for (const host of result.plannedHosts) plannedHosts.add(host);
    for (const host of result.launchedHosts) activeHosts.add(host);
    failedHosts.push(...result.failedHosts);
  }

  const requestedThreads = requests.reduce((total, request) => total + request.threads, 0);
  return freezeResult({
    plannedRam,
    launchedRam: launchedThreads * scriptRam,
    plannedThreads,
    launchedThreads,
    plannedHosts: Object.freeze([...plannedHosts].sort(compareHosts)),
    activeHosts: Object.freeze([...activeHosts].sort(compareHosts)),
    failedHosts: Object.freeze(failedHosts.sort((a, b) => compareHosts(a.host, b.host) || a.reason.localeCompare(b.reason))),
    success: launchedThreads === requestedThreads,
    explanation: `Normal money roles launched for ${options.target}: ${launchedThreads}/${requestedThreads} requested thread(s); ${requests.map((request) => `${request.args[0]}=${request.threads}`).join(", ")}.`,
  });
}

function buildRequests(script: string, target: string, totalThreads: number): ExecutionRequest[] {
  const requests: ExecutionRequest[] = [];
  let remaining = totalThreads;

  for (let index = 0; index < ROLE_RATIOS.length; index++) {
    const definition = ROLE_RATIOS[index];
    const isLast = index === ROLE_RATIOS.length - 1;
    const threads = isLast
      ? remaining
      : Math.max(1, Math.floor(totalThreads * definition.ratio));
    remaining -= threads;
    if (threads <= 0) continue;
    requests.push({
      role: "money",
      script,
      threads,
      args: [definition.role, target],
      priority: definition.priority,
    });
  }

  return requests.sort((a, b) => b.priority - a.priority);
}

function freezeResult(result: MoneyEngineResult): MoneyEngineResult {
  return Object.freeze(result);
}

function compareHosts(a: string, b: string): number {
  if (a === "home") return 1;
  if (b === "home") return -1;
  return a.localeCompare(b);
}
