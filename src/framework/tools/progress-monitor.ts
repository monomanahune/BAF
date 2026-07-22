import type { NS } from "@ns";
import { createProgressSnapshot } from "../progress/progress-snapshot";
import { analyzeProgress } from "../progress/progress-analyzer";
import {
  predictHackingLevelEta,
  predictDaedalusRepEta,
  predictMoneyEta,
} from "../progress/progress-predictor";
import { printRates, printPrediction } from "../progress/progress-report";
import { resolveHackingLevelTarget } from "../progress/hacking-target";

export async function main(ns: NS): Promise<void> {
  const intervalSeconds = Number(ns.args[0] ?? 60);
  const targetHackLevel = resolveHackingLevelTarget(ns, ns.args[1]);
  const targetMoney = Number(ns.args[2] ?? 0);
  const targetDaedalusRep = Number(ns.args[3] ?? 0);

  ns.tprint(`[MONITOR] Interval=${intervalSeconds}s`);
  ns.tprint(
    `[MONITOR] Hacking target=${ns.format.number(targetHackLevel.value)} ` +
      `source=${targetHackLevel.source} | ${targetHackLevel.explanation}`
  );

  let previous = createProgressSnapshot(ns);

  while (true) {
    await ns.sleep(intervalSeconds * 1000);

    const current = createProgressSnapshot(ns);
    const rates = analyzeProgress(previous, current);

    ns.tprint("");
    ns.tprint("========================================");
    ns.tprint(`Progress over last ${intervalSeconds}s`);
    ns.tprint("========================================");

    printRates(ns, rates);

    printPrediction(
      ns,
      predictHackingLevelEta(ns, current, rates, targetHackLevel.value)
    );

    if (targetMoney > 0) {
      printPrediction(ns, predictMoneyEta(current, rates, targetMoney));
    }

    if (targetDaedalusRep > 0) {
      printPrediction(
        ns,
        predictDaedalusRepEta(current, rates, targetDaedalusRep)
      );
    }

    previous = current;
  }
}
