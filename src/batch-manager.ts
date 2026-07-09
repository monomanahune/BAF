import type { NS } from "@ns";
import { createBatchPlan } from "./framework/common/scheduler";
import { calculateBatchThreads } from "./framework/common/batching";
import { execDistributed } from "./lib/engine";

type BatchThreads = {
  hackThreads: number;
  weaken1Threads: number;
  growThreads: number;
  weaken2Threads: number;
};

export async function main(ns: NS): Promise<void> {
  const target = String(ns.args[0] ?? "n00dles");
  const requestedHackRatio = Number(ns.args[1] ?? 0.05);
  const batchInterval = Number(ns.args[2] ?? 2000);
  const homeReservedRam = Number(ns.args[3] ?? 8);

  const hackScript = "hack-once.js";
  const growScript = "grow-once.js";
  const weakenScript = "weaken-once.js";

  const hackRam = ns.getScriptRam(hackScript, "home");
  const growRam = ns.getScriptRam(growScript, "home");
  const weakenRam = ns.getScriptRam(weakenScript, "home");

  while (true) {
    const plan = createBatchPlan(ns, target, 200);

    const batch = findFittingBatch(ns, target, requestedHackRatio, {
      hackRam,
      growRam,
      weakenRam,
      homeReservedRam,
    });

    if (!batch) {
      ns.tprint(`[WARN] Aucun batch viable pour ${target}. Retry dans 10s.`);
      await ns.sleep(10_000);
      continue;
    }

    const { ratio, threads, estimatedRam } = batch;

    ns.print(
      `[BATCH] ${target} ratio=${(ratio * 100).toFixed(2)}% ` +
      `H=${threads.hackThreads} W1=${threads.weaken1Threads} ` +
      `G=${threads.growThreads} W2=${threads.weaken2Threads} ` +
      `RAM≈${ns.format.ram(estimatedRam)}`
    );

    const okHack = await execDistributed(
      ns,
      hackScript,
      threads.hackThreads,
      [target, plan.hackDelay],
      { homeReservedRam }
    );

    const okW1 = await execDistributed(
      ns,
      weakenScript,
      threads.weaken1Threads,
      [target, plan.weaken1Delay],
      { homeReservedRam }
    );

    const okGrow = await execDistributed(
      ns,
      growScript,
      threads.growThreads,
      [target, plan.growDelay],
      { homeReservedRam }
    );

    const okW2 = await execDistributed(
      ns,
      weakenScript,
      threads.weaken2Threads,
      [target, plan.weaken2Delay],
      { homeReservedRam }
    );

    if (!okHack || !okW1 || !okGrow || !okW2) {
      ns.tprint(
        `[WARN] Batch incomplet malgré ajustement auto. Pause avant retry.`
      );
      await ns.sleep(10_000);
      continue;
    }

    await ns.sleep(batchInterval);
  }
}

function findFittingBatch(
  ns: NS,
  target: string,
  requestedHackRatio: number,
  opts: {
    hackRam: number;
    growRam: number;
    weakenRam: number;
    homeReservedRam: number;
  }
): { ratio: number; threads: BatchThreads; estimatedRam: number } | null {
  let ratio = requestedHackRatio;

  const availableRam = getAvailableNetworkRam(ns, opts.homeReservedRam);

  while (ratio >= 0.001) {
    const threads = calculateBatchThreads(ns, target, {
      hackMoneyRatio: ratio,
    });

    if (!isUsableBatch(threads)) {
      ratio *= 0.8;
      continue;
    }

    const estimatedRam =
      threads.hackThreads * opts.hackRam +
      threads.weaken1Threads * opts.weakenRam +
      threads.growThreads * opts.growRam +
      threads.weaken2Threads * opts.weakenRam;

    if (estimatedRam <= availableRam) {
      return { ratio, threads, estimatedRam };
    }

    ratio *= 0.8;
  }

  return null;
}

function isUsableBatch(threads: BatchThreads): boolean {
  return (
    threads.hackThreads > 0 &&
    threads.weaken1Threads >= 0 &&
    threads.growThreads > 0 &&
    threads.weaken2Threads >= 0
  );
}

function getAvailableNetworkRam(ns: NS, homeReservedRam: number): number {
  let total = 0;

  for (const server of scanAll(ns)) {
    if (!ns.hasRootAccess(server)) continue;

    const maxRam = ns.getServerMaxRam(server);
    const usedRam = ns.getServerUsedRam(server);

    if (maxRam <= 0) continue;

    const reserved = server === "home" ? homeReservedRam : 0;
    const free = Math.max(0, maxRam - usedRam - reserved);

    total += free;
  }

  return total;
}

function scanAll(ns: NS): string[] {
  const visited = new Set<string>();
  const queue = ["home"];

  while (queue.length > 0) {
    const host = queue.shift()!;
    if (visited.has(host)) continue;

    visited.add(host);

    for (const next of ns.scan(host)) {
      if (!visited.has(next)) {
        queue.push(next);
      }
    }
  }

  return [...visited];
}
