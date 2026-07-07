import type { NS } from "@ns";

export async function main(ns: NS): Promise<void> {
  const target = String(ns.args[0] ?? "n00dles");

  const securityThreshold = 0.5;
  const moneyThreshold = 0.99;

  while (true) {
    const sec = ns.getServerSecurityLevel(target);
    const minSec = ns.getServerMinSecurityLevel(target);
    const money = ns.getServerMoneyAvailable(target);
    const maxMoney = ns.getServerMaxMoney(target);
    const moneyRatio = money / Math.max(maxMoney, 1);

    ns.print(
      `PREP ${target} money=${ns.format.percent(moneyRatio)} sec=${sec.toFixed(2)}/${minSec.toFixed(2)}`
    );

    if (sec > minSec + securityThreshold) {
      await ns.weaken(target);
      continue;
    }

    if (moneyRatio < moneyThreshold) {
      await ns.grow(target);
      continue;
    }

    ns.tprint(`[PREP DONE] ${target}`);
    return;
  }
}