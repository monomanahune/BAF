import type { NS } from "@ns";
import { AccessCapabilityRepository } from "../progression/access-capability-repository";
import { ACCESS_PROGRAMS, planAccessPrograms } from "../progression/access-program";
import { FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION } from "../progression/functional-recovery-config";

export async function main(ns: NS): Promise<void> {
  const reserve = Number(ns.args[0] ?? FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.financialReserve);
  const observation = new AccessCapabilityRepository(ns).observe();
  const planning = planAccessPrograms(observation, Number.isFinite(reserve) ? reserve : FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.financialReserve, ACCESS_PROGRAMS, {
    maximumPurchaseCost: FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION.maximumPurchaseCost,
    allowPrerequisiteBridge: true,
  });
  ns.tprint(`[ACCESS][OBSERVATION] status=${observation.status} TOR=${observation.torStatus} owned=${observation.ownedPrograms.join(",") || "none"}`);
  ns.tprint(`[ACCESS][PLAN] status=${planning.status} next=${planning.acquisition?.item.name ?? "none"}`);
  ns.tprint(`[ACCESS][BUDGET] cost=${planning.acquisition?.cost ?? 0} money=${observation.money} spendable=${planning.spendableMoney} reserve=${planning.reserve}`);
  ns.tprint(`[ACCESS][ROOTABLE] ${planning.acquisition?.newlyRootableServers.map((server) => server.hostname).join(",") || "none"}`);
  ns.tprint(`[ACCESS][RAM] immediate=${planning.acquisition?.projectedUsableRamGain ?? 0}GB prerequisite=${planning.acquisition?.prerequisiteProjectedRamGain ?? 0}GB`);
  ns.tprint(`[ACCESS][WHY] ${planning.explanation}`);
  for (const warning of observation.warnings) ns.tprint(`[ACCESS][WARN] ${warning}`);
  for (const error of [...observation.errors, ...planning.blockers]) ns.tprint(`[ACCESS][ERROR] ${error}`);
}
