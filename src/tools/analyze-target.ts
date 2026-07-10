import type { NS } from "@ns";

export async function main(ns: NS): Promise<void> {
  const target = String(ns.args[0] ?? "n00dles");

  const money = ns.getServerMoneyAvailable(target);
  const maxMoney = ns.getServerMaxMoney(target);
  const moneyRatio = money / Math.max(maxMoney, 1);

  const sec = ns.getServerSecurityLevel(target);
  const minSec = ns.getServerMinSecurityLevel(target);

  ns.tprint(`=== ${target} ===`);
  ns.tprint(`Hack level required: ${ns.getServerRequiredHackingLevel(target)}`);
  ns.tprint(`Money: ${ns.format.number(money)} / ${ns.format.number(maxMoney)} (${ns.format.percent(moneyRatio)})`);
  ns.tprint(`Security: ${sec.toFixed(2)} / ${minSec.toFixed(2)}`);
  ns.tprint(`Hack time: ${ns.format.time(ns.getHackTime(target))}`);
  ns.tprint(`Grow time: ${ns.format.time(ns.getGrowTime(target))}`);
  ns.tprint(`Weaken time: ${ns.format.time(ns.getWeakenTime(target))}`);
  ns.tprint(`Hack % per thread: ${ns.format.percent(ns.hackAnalyze(target))}`);
  ns.tprint(`Hack chance: ${ns.format.percent(ns.hackAnalyzeChance(target))}`);
}