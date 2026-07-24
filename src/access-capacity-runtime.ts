import type { NS } from "@ns";
import { AccessRuntimeCapacityManager } from "./framework/managers/access-runtime-capacity-manager";
import {
  AccessRecoveryEvidenceStore,
  createCapacityCycleEvidence,
  observeAccessRecoveryRuntime,
} from "./framework/progression/access-recovery-evidence";
import {
  FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION,
  FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS,
} from "./framework/progression/functional-recovery-config";

const ACCESS_RUNTIME_SCRIPT = "access-runtime.js";

export async function main(ns: NS): Promise<void> {
  ns.disableLog("sleep");
  const configuration = FUNCTIONAL_RECOVERY_ACCESS_CAPACITY_CONFIGURATION;
  const requestedHomeReserve = Number(ns.args[0]);
  const homeReservedRam = Number.isFinite(requestedHomeReserve) && requestedHomeReserve >= 0
    ? requestedHomeReserve
    : configuration.homeReservedRam;
  const manager = new AccessRuntimeCapacityManager(
    ns,
    ACCESS_RUNTIME_SCRIPT,
    homeReservedRam,
    configuration
  );
  const evidence = new AccessRecoveryEvidenceStore(ns);
  let previousSignature = "";

  while (true) {
    try {
      const before = observeAccessRecoveryRuntime(
        ns,
        homeReservedRam,
        FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS
      );
      const result = manager.runCycle();
      const after = observeAccessRecoveryRuntime(
        ns,
        homeReservedRam,
        FUNCTIONAL_RECOVERY_TACTICAL_SCRIPTS
      );
      try {
        await evidence.append(createCapacityCycleEvidence(result, before, after));
      } catch (error) {
        ns.print(`[ACCESS][CAPACITY][EVIDENCE][ERROR] ${message(error)}`);
      }
      const signature = JSON.stringify({
        status: result.status,
        requiredRam: result.plan.requiredRam,
        targetRam: result.plan.targetRam,
        cost: result.plan.cost,
        money: result.plan.money,
        validation: result.validationStatus,
        acquired: result.acquiredHostname,
        errors: result.errors,
      });
      printDiagnostics(ns, result);
      if (signature !== previousSignature || result.purchaseAttempts > 0) {
        ns.tprint(
          `[ACCESS][CAPACITY] status=${result.status} required=${result.plan.requiredRam}GB ` +
          `target=${result.plan.targetRam}GB cost=${result.plan.cost} money=${result.plan.money} ` +
          `reserve=${result.plan.reserve} validation=${result.validationStatus} attempts=${result.purchaseAttempts} ` +
          `host=${result.acquiredHostname ?? "none"} | ${result.plan.reason}`
        );
        previousSignature = signature;
      }
      if (result.status === "capacity-available" || result.status === "acquired" || result.status === "disabled") {
        return;
      }
    } catch (error) {
      const detail = message(error);
      ns.print(`[ACCESS][CAPACITY][ERROR] ${detail}`);
      if (previousSignature !== `failed:${detail}`) ns.tprint(`[ACCESS][CAPACITY][ERROR] ${detail}; a full observation will run after cooldown.`);
      previousSignature = `failed:${detail}`;
    }
    await ns.sleep(configuration.observationIntervalMs);
  }
}

function printDiagnostics(ns: NS, result: ReturnType<AccessRuntimeCapacityManager["runCycle"]>): void {
  ns.print(`[ACCESS][CAPACITY][OBSERVE] status=${result.observation.status} script=${result.observation.script} required=${result.observation.requiredRam}GB hosts=${result.observation.hosts.length} purchased=${result.observation.purchasedServers.length}/${result.observation.serverLimit}`);
  ns.print(`[ACCESS][CAPACITY][PLAN] status=${result.plan.status} target=${result.plan.targetRam}GB host=${result.plan.projectedHostname ?? "none"} reason=${result.plan.reason}`);
  ns.print(`[ACCESS][CAPACITY][BUDGET] cost=${result.plan.cost} money=${result.plan.money} spendable=${result.plan.spendableMoney} reserve=${result.plan.reserve}`);
  ns.print(`[ACCESS][CAPACITY][VALIDATION] status=${result.validationStatus}`);
  ns.print(`[ACCESS][CAPACITY][PURCHASE] status=${result.execution?.status ?? "not-attempted"} attempts=${result.purchaseAttempts} host=${result.acquiredHostname ?? "none"} ram=${result.acquiredRam}GB`);
  for (const error of result.errors) ns.print(`[ACCESS][CAPACITY][ERROR] ${error}`);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
