import type { NS } from "@ns";
import { getTargetScores } from "../framework/common/targeting";

export async function main(ns: NS): Promise<void> {

  const sortOrder = String(ns.args[0] ?? "money");
  let scores = getTargetScores(ns)

  if(sortOrder == "money") {
    scores
    .sort((a, b) => b.moneyScore - a.moneyScore)
  }
  else if(sortOrder == "xp") {
    scores
    .sort((a, b) => b.xpScore - a.xpScore)
  }
  else {
    scores
    .sort((a, b) => b.balancedScore - a.balancedScore)
  }

  for (const s of scores) {
    ns.tprint(
      `${s.server} | money=${ns.format.number(s.moneyScore)} | xp=${ns.format.number(s.xpScore)} | balanced=${ns.format.number(s.balancedScore)}`
    );
  }
}
