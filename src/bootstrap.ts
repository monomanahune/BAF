import type { NS } from "@ns";
import {
  deployAll,
  deployFarm,
  DeployOptions,
  FarmDeployOptions,
  isTargetPrepared,
  rootAll,
} from "./lib/engine";
import { findBestTarget } from "./framework/common/targeting";
import { getRootedServers } from "./framework/common/network";
import { getGameState } from "./lib/game-state";
import { decideBootstrapState } from "./lib/bootstrap-state";

export async function main(ns: NS): Promise<void> {
  let currentTarget = "";
  let currentState = "";
  let mode: "prepare" | "farm" = "prepare";
  let rootedServersCount = getRootedServers(ns).length;

  while (true) {
    const gameState = getGameState(ns);
    const decision = decideBootstrapState(ns, gameState);

    const newRootedServers = rootAll(ns);
    const currentRootedServersCount = getRootedServers(ns).length;

    const bestTarget = findBestTarget(ns, decision.targetGoal) ?? "n00dles";

    const targetChanged = bestTarget !== currentTarget;
    const stateChanged = decision.state !== currentState;
    const rootedChanged =
      newRootedServers > 0 || currentRootedServersCount !== rootedServersCount;

    const prepared = isTargetPrepared(ns, bestTarget, 0.95, 2);

    if (targetChanged || stateChanged || rootedChanged) {
      currentTarget = bestTarget;
      currentState = decision.state;
      rootedServersCount = currentRootedServersCount;
      mode = prepared ? "farm" : "prepare";

      ns.tprint(
        `[${decision.state}] ${decision.message} target=${bestTarget}, goal=${decision.targetGoal}, mode=${mode}`
      );

      if (mode === "prepare") {
        const options: DeployOptions = {
          homeReservedRam: decision.homeReservedRam,
        };

        await deployAll(ns, "prepare.js", bestTarget, true, options);
      } else {
        const options: FarmDeployOptions = {
          homeReservedRam: decision.homeReservedRam,
          hackRatio: 0.45,
          growRatio: 0.35,
          weakenRatio: 0.20,
        };

        await deployFarm(ns, bestTarget, true, options);
      }
    }

    if (mode === "prepare" && prepared) {
      ns.tprint(`[PREP DONE] ${bestTarget}. Switching to farm mode.`);

      mode = "farm";

      const options: FarmDeployOptions = {
        homeReservedRam: decision.homeReservedRam,
        hackRatio: 0.45,
        growRatio: 0.35,
        weakenRatio: 0.20,
      };

      await deployFarm(ns, bestTarget, true, options);
    }

    await ns.sleep(30_000);
  }
}
