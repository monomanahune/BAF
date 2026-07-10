import type { NS } from "@ns";

export async function main(ns: NS): Promise<void> {
  const target = String(ns.args[0] ?? "sigma-cosmetics");
  const reservedRam = Number(ns.args[1] ?? 4);

  while (true) {
    const money = ns.getServerMoneyAvailable(target);
    const maxMoney = ns.getServerMaxMoney(target);
    const sec = ns.getServerSecurityLevel(target);
    const minSec = ns.getServerMinSecurityLevel(target);

    ns.tprint(
      `[PREP] ${target} money=${ns.format.percent(money / maxMoney)} sec=${sec.toFixed(2)}/${minSec.toFixed(2)}`
    );

    if (money >= maxMoney * 0.95 && sec <= minSec + 1) {
      ns.tprint(`[PREP DONE] ${target}`);
      return;
    }

    if (money < maxMoney * 0.95) {
      ns.tprint(`[PREP] grow wave`);
      ns.run("deploy-all.js", 1, "grow-once.js", false, target, reservedRam);
      await ns.sleep(ns.getGrowTime(target) + 2000);
    }

    ns.tprint(`[PREP] weaken wave`);
    ns.run("deploy-all.js", 1, "weaken-once.js", false, target, reservedRam);
    await ns.sleep(ns.getWeakenTime(target) + 2000);
  }
}