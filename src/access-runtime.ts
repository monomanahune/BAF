import type { NS } from "@ns";
import { AccessAcquisitionManager } from "./framework/managers/access-acquisition-manager";
import {
  AccessRecoveryEvidenceStore,
  createAccessCycleEvidence,
  observeAccessRecoveryRuntime,
} from "./framework/progression/access-recovery-evidence";
import {
  FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION,
  FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION,
  FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS,
} from "./framework/progression/functional-recovery-config";

export async function main(ns: NS): Promise<void> {
  ns.disableLog("sleep");
  const configuration = FUNCTIONAL_RECOVERY_ACCESS_CONFIGURATION;
  const manager = new AccessAcquisitionManager(ns, configuration);
  const evidence = new AccessRecoveryEvidenceStore(ns);
  let previousSignature = "";

  while (true) {
    try {
      const before = observeAccessRecoveryRuntime(
        ns,
        FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.homeReservedRam,
        FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS
      );
      const result = manager.runCycle();
      const after = observeAccessRecoveryRuntime(
        ns,
        FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION.homeReservedRam,
        FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS
      );
      try {
        await evidence.append(createAccessCycleEvidence(result, before, after));
      } catch (error) {
        ns.print(`[ACCESS][EVIDENCE][ERROR] ${message(error)}`);
      }
      const acquisition = result.planning.acquisition;
      const signature = JSON.stringify({
        status: result.status,
        owned: result.observation.ownedPrograms,
        tor: result.observation.torStatus,
        plan: acquisition?.item.name ?? null,
        validation: result.acquisition?.validation.status ?? null,
        purchase: result.acquisition?.status ?? null,
        rooted: result.newRootedHostCount,
        errors: result.errors,
      });
      printAccessDiagnostics(ns, result);
      if (signature !== previousSignature || result.purchaseAttempts > 0) {
        ns.tprint(
          `[ACCESS] status=${result.status} TOR=${result.observation.torStatus} ` +
          `owned=${result.observation.ownedPrograms.join(",") || "none"} next=${acquisition?.item.name ?? "none"} ` +
          `cost=${acquisition?.cost ?? 0} money=${result.observation.money} reserve=${result.planning.reserve} ` +
          `rootable=${acquisition?.newlyRootableServers.map((server) => server.hostname).join(",") || "none"} ` +
          `projectedRam=${acquisition?.projectedUsableRamGain ?? 0}GB validation=${result.acquisition?.validation.status ?? "not-attempted"} ` +
          `purchase=${result.acquisition?.status ?? "not-attempted"} newRooted=${result.newRootedHostCount} newRam=${result.newUsableRam}GB`
        );
        previousSignature = signature;
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      ns.print(`[ACCESS][ERROR] Unhandled access cycle failure: ${detail}`);
      if (previousSignature !== `failed:${detail}`) ns.tprint(`[ACCESS][ERROR] ${detail}; the next cycle will start with a complete observation.`);
      previousSignature = `failed:${detail}`;
    }
    await ns.sleep(configuration.observationIntervalMs);
  }
}

function printAccessDiagnostics(ns: NS, result: ReturnType<AccessAcquisitionManager["runCycle"]>): void {
  const plan = result.planning.acquisition;
  ns.print(`[ACCESS][CAPABILITIES] observation=${result.observation.status} TOR=${result.observation.torStatus} owned=${result.observation.ownedPrograms.join(",") || "none"}`);
  ns.print(`[ACCESS][PLAN] status=${result.planning.status} next=${plan?.item.name ?? "none"} reason=${result.planning.explanation}`);
  ns.print(`[ACCESS][BUDGET] cost=${plan?.cost ?? 0} available=${result.observation.money} spendable=${result.planning.spendableMoney} reserve=${result.planning.reserve}`);
  ns.print(`[ACCESS][IMPACT] newlyRootable=${plan?.newlyRootableServers.map((server) => server.hostname).join(",") || "none"} projectedUsableRam=${plan?.projectedUsableRamGain ?? 0}GB prerequisiteRam=${plan?.prerequisiteProjectedRamGain ?? 0}GB`);
  ns.print(`[ACCESS][VALIDATION] status=${result.acquisition?.validation.status ?? (result.status === "cooldown-active" ? "cooldown active" : "not attempted")}`);
  ns.print(`[ACCESS][PURCHASE] status=${result.acquisition?.status ?? "not attempted"} attempts=${result.purchaseAttempts} spent=${result.acquisition?.actualSpend ?? 0}`);
  ns.print(`[ACCESS][ROOT] status=${result.rootExpansion ? (result.rootExpansion.failures.length > 0 ? "partial" : "completed") : "not run"} newRootedHosts=${result.newRootedHostCount} newUsableRam=${result.newUsableRam}GB`);
  for (const error of result.errors) ns.print(`[ACCESS][ERROR] ${error}`);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
