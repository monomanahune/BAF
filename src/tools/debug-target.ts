import type { NS } from "@ns";
import { getTargetScores } from "../framework/common/targeting";

export async function main(ns: NS): Promise<void> {
  const scores = getTargetScores(ns)
    .sort((a, b) => b.moneyScore - a.moneyScore)
    .slice(0, 15);

  for (const s of scores) {
    ns.tprint(
      `${s.server} | money=${ns.format.number(s.moneyScore)} | xp=${ns.format.number(s.xpScore)} | balanced=${ns.format.number(s.balancedScore)}`
    );
  }
}
