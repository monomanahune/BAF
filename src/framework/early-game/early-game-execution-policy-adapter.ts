import type { RamPolicy } from "../scheduler/ram-allocator";
import type { EarlyGameRuntimeProfile } from "./early-game-runtime-model";

export function adaptEarlyGameExecutionPolicy(profile: EarlyGameRuntimeProfile): RamPolicy {
  if (profile.targetMode === "xp") {
    return {
      moneyRatio: 0,
      xpRatio: 1,
      shareRatio: 0,
      homeReservedRam: profile.homeReserve,
    };
  }

  if (profile.targetMode === "money") {
    return {
      moneyRatio: 1,
      xpRatio: 0,
      shareRatio: 0,
      homeReservedRam: profile.homeReserve,
    };
  }

  return {
    moneyRatio: 0.6,
    xpRatio: 0.4,
    shareRatio: 0,
    homeReservedRam: profile.homeReserve,
  };
}
