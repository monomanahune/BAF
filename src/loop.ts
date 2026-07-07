import type { NS } from "@ns";

export async function main(ns: NS): Promise<void> {
  const server = String(ns.args[0] ?? "n00dles");
  const cooldown = 1000;

  const securityThreshold = 2;
  const moneyThreshold = 0.95;

  while (true) {
    const securityLevel = ns.getServerSecurityLevel(server);
    const minSecurity = ns.getServerMinSecurityLevel(server);
    const moneyAvailable = ns.getServerMoneyAvailable(server);
    const maxMoney = ns.getServerMaxMoney(server);
    const moneyPercentage = moneyAvailable / Math.max(maxMoney, 1);

    ns.print("===================");
    ns.print(`time=${new Date().toISOString()}`);
    ns.print(`target=${server}`);
    ns.print(
      `money=${ns.format.number(moneyAvailable)}/${ns.format.number(maxMoney)} (${ns.format.percent(moneyPercentage)})`
    );
    ns.print(`sec=${securityLevel.toFixed(2)}/${minSecurity.toFixed(2)}`);

    if (!ns.hasRootAccess(server)) {
      ns.tprint(`[ERROR] Le serveur ${server} n'est pas rooté. Arrêt du script.`);
      await ns.sleep(cooldown);
      continue;
    }

    if (securityLevel > minSecurity + securityThreshold) {
      await ns.weaken(server);
      await ns.sleep(cooldown);
      continue;
    }

    if (moneyAvailable < maxMoney * moneyThreshold) {
      await ns.grow(server);
      await ns.sleep(cooldown);
      continue;
    }

    await ns.hack(server);
    await ns.sleep(cooldown);
  }
}