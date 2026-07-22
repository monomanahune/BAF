import type { NS } from "@ns";
import { createProgressSnapshot } from "../progress/progress-snapshot";
import { analyzeProgress } from "../progress/progress-analyzer";
import {
  predictHackingLevelEta,
  predictMoneyEta,
  predictDaedalusRepEta,
} from "../progress/progress-predictor";
import { printRates, printPrediction } from "../progress/progress-report";
import { resolveHackingLevelTarget } from "../progress/hacking-target";

export async function main(ns: NS): Promise<void> {
  const targetType = String(ns.args[0] ?? "hack");
  const isHackingTarget = targetType === "hack" || targetType === "hacking";
  const hackingTarget = isHackingTarget
    ? resolveHackingLevelTarget(ns, ns.args[1])
    : null;
  const targetValue = hackingTarget?.value ?? Number(ns.args[1] ?? 9000);
  const sampleSeconds = Number(ns.args[2] ?? 60);

  ns.tprint("========================================");
  ns.tprint(" ETA SAMPLER");
  ns.tprint("========================================");
  ns.tprint(`Target type : ${targetType}`);
  ns.tprint(`Target value: ${ns.format.number(targetValue)}`);
  if (hackingTarget) {
    ns.tprint(`Target source: ${hackingTarget.source}`);
  }
  ns.tprint(`Sample time : ${sampleSeconds}s`);
  ns.tprint("Sampling...");

  const before = createProgressSnapshot(ns);
  await ns.sleep(sampleSeconds * 1000);
  const after = createProgressSnapshot(ns);

  const rates = analyzeProgress(before, after);

  ns.tprint("");
  printRates(ns, rates);

  if (isHackingTarget) {
    printPrediction(ns, predictHackingLevelEta(ns, after, rates, targetValue));
    return;
  }

  if (targetType === "money") {
    printPrediction(ns, predictMoneyEta(after, rates, targetValue));
    return;
  }

  if (
    targetType === "rep" ||
    targetType === "daedalus" ||
    targetType === "daedalus-rep"
  ) {
    printPrediction(ns, predictDaedalusRepEta(after, rates, targetValue));
    return;
  }

  ns.tprint(`[ERROR] Unknown target type: ${targetType}`);
  ns.tprint("Use: hack | money | rep");
}
