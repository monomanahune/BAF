import type { NS } from "@ns";
import type { ProgressRates } from "./progress-analyzer";
import type { EtaPrediction } from "./progress-predictor";

export function printRates(ns: NS, rates: ProgressRates): void {
  ns.tprint("=== PROGRESS RATES ===");
  ns.tprint(`Hack XP/sec      : ${ns.format.number(rates.hackingXpPerSecond)}`);
  ns.tprint(
    `Hack levels/hour : ${ns.format.number(
      rates.hackingLevelsPerSecond * 3600
    )}`
  );
  ns.tprint(`Money/sec        : ${ns.format.number(rates.moneyPerSecond)}`);
  ns.tprint(
    `Daedalus rep/sec : ${ns.format.number(rates.daedalusRepPerSecond)}`
  );
}

export function printPrediction(ns: NS, prediction: EtaPrediction): void {
  ns.tprint("=== ETA PREDICTION ===");
  ns.tprint(`Target     : ${prediction.target}`);
  ns.tprint(`Mode       : ${prediction.mode}`);
  ns.tprint(`Current    : ${ns.format.number(prediction.currentValue)}`);
  ns.tprint(`Goal       : ${ns.format.number(prediction.targetValue)}`);
  ns.tprint(`Remaining  : ${ns.format.number(prediction.remaining)}`);
  ns.tprint(
    `ETA        : ${
      prediction.etaSeconds === null
        ? "unknown"
        : ns.format.time(prediction.etaSeconds * 1000)
    }`
  );
}