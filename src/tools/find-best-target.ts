import { NS } from "@ns";
import { findBestTarget, TargetGoal } from "../framework/common/targeting";

export async function main(ns: NS): Promise<void> {
  
    let goal: TargetGoal = "balanced";

    switch(ns.args[0]) {
        case "money":
            goal = "money";
            break;
        case "xp":
            goal = "xp";
            break;
        default:
            goal = "balanced";
            break;
    }

    ns.tprint(`Best target for ${goal} is ${findBestTarget(ns, goal)}`);
}
