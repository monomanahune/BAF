import type { NS } from "@ns";
import { findBestTarget } from "../common/targeting";

export interface TargetSelection {
  moneyTarget: string;
  xpTarget: string;
}

export function selectAutopilotTargets(ns: NS): TargetSelection {
  return {
    moneyTarget: findBestTarget(ns, "money") ?? "n00dles",
    xpTarget: findBestTarget(ns, "xp") ?? "joesguns",
  };
}
