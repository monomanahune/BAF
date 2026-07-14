import type { NS } from "@ns";

// Current framework entry point.
import { runInfrastructureManager } from "./framework/managers/infrastructure-manager";
import {
  allocateRuntimeRam,
  stopManagedRuntimeScripts,
} from "./framework/managers/runtime-manager";
import { selectAutopilotTargets } from "./framework/managers/target-manager";
import { isMoneyTargetPrepared, runMoneyManager } from "./framework/managers/money-manager";
import { runXpManager } from "./framework/managers/xp-manager";
import { runShareManager } from "./framework/managers/share-manager";
import { manageFaction } from "./framework/managers/faction-manager";
import { determineRunState } from "./framework/state/run-state-machine";
import { GameContext } from "./framework/context/game-context"; 
import { analyzeBottleneck } from "./framework/decision/bottleneck-analyzer"
import { createDefaultStrategicRuntimeConfiguration } from "./framework/runtime-integration/strategic-runtime-model";
import { StrategicRuntimeScheduler } from "./framework/runtime-integration/strategic-runtime-scheduler";
import { StrategicRuntimeInputAssembler } from "./framework/runtime-integration/strategic-runtime-input-assembler";
import { StrategicRuntimeCoordinator } from "./framework/runtime-integration/strategic-runtime-coordinator";
import { NsStrategicRuntimeDiagnosticsSink } from "./framework/runtime-integration/strategic-runtime-diagnostics";
import { getStrategicRuntimeHistoryStore } from "./framework/runtime-integration/strategic-runtime-history-singleton";
import {
  createDefaultStrategicRuntimeReadinessConfiguration,
} from "./framework/runtime-integration/strategic-runtime-readiness-model";
import { StrategicRuntimeReadinessInputAssembler } from "./framework/runtime-integration/strategic-runtime-readiness-input-assembler";
import { StrategicRuntimeReadinessCoordinator } from "./framework/runtime-integration/strategic-runtime-readiness-coordinator";
import { NsStrategicRuntimeReadinessDiagnosticsSink } from "./framework/runtime-integration/strategic-runtime-readiness-diagnostics";
import { createDefaultStrategicRuntimeApprovalPolicy } from "./framework/runtime-integration/strategic-runtime-approval-model";
import { StrategicRuntimeApprovalPolicyEvaluator } from "./framework/runtime-integration/strategic-runtime-approval-policy";
import { StrategicRuntimeExecutionCoordinator } from "./framework/runtime-integration/strategic-runtime-execution-coordinator";
import { NsStrategicRuntimeExecutionDiagnosticsSink } from "./framework/runtime-integration/strategic-runtime-execution-diagnostics";
import { StrategicExecutionReadinessEvaluator } from "./framework/strategy/strategic-execution-readiness";
import { StrategicExecutionGateway } from "./framework/strategy/strategic-execution-gateway";
import { InfrastructureStrategicExecutionAdapter } from "./framework/infrastructure/infrastructure-strategic-execution-adapter";
import { executePurchasedServerPlan } from "./framework/infrastructure/purchased-server-executor";
import { EarlyGameRuntimeCoordinator } from "./framework/early-game/early-game-runtime-coordinator";
import { createDefaultEarlyGameRuntimeConfiguration } from "./framework/early-game/early-game-runtime-model";

const MANAGED_SCRIPTS = [
  "loop.js",
  "farm-xp.js",
  "share-ram-loop.js",
  "hack-once.js",
  "grow-once.js",
  "weaken-once.js",
  "batch-manager.js",
  "bootstrap.js",
  "prepare.js",
  "farm.js",
]; 

export async function main(ns: NS): Promise<void> {

  let lastSignature = "";
  const strategicRuntimeConfiguration = createDefaultStrategicRuntimeConfiguration();
  const strategicRuntimeCoordinator = new StrategicRuntimeCoordinator(
    strategicRuntimeConfiguration,
    new StrategicRuntimeScheduler(),
    new StrategicRuntimeInputAssembler(ns, strategicRuntimeConfiguration),
    new NsStrategicRuntimeDiagnosticsSink(ns)
  );
  const strategicRuntimeHistoryStore = getStrategicRuntimeHistoryStore();
  const strategicRuntimeReadinessConfiguration = createDefaultStrategicRuntimeReadinessConfiguration();
  const strategicRuntimeReadinessDiagnostics = new NsStrategicRuntimeReadinessDiagnosticsSink(ns);
  const strategicRuntimeReadinessCoordinator = new StrategicRuntimeReadinessCoordinator(
    new StrategicRuntimeReadinessInputAssembler(
      ns,
      strategicRuntimeConfiguration,
      strategicRuntimeReadinessConfiguration
    ),
    new StrategicExecutionReadinessEvaluator(),
    strategicRuntimeReadinessConfiguration
  );
  const strategicRuntimeExecutionDiagnostics = new NsStrategicRuntimeExecutionDiagnosticsSink(ns);
  const strategicRuntimeExecutionCoordinator = new StrategicRuntimeExecutionCoordinator(
    createDefaultStrategicRuntimeApprovalPolicy(),
    new StrategicRuntimeApprovalPolicyEvaluator(),
    new StrategicExecutionGateway(),
    new InfrastructureStrategicExecutionAdapter(),
    (plan, options) => executePurchasedServerPlan(ns, plan, options),
    strategicRuntimeHistoryStore
  );
  const earlyGameRuntimeCoordinator = new EarlyGameRuntimeCoordinator(
    ns,
    createDefaultEarlyGameRuntimeConfiguration()
  );

  while (true) {
    runInfrastructureManager(ns);

    const ctx = new GameContext(ns);
    const state = determineRunState(ns, ctx);
    const bottleneck = analyzeBottleneck(ns, ctx);

    ns.tprint(
      `[BOTTLENECK] ${bottleneck.bottleneck} | ${bottleneck.reason}`
    );

    const policy = {
      moneyRatio: bottleneck.policy.moneyRatio,
      xpRatio: bottleneck.policy.xpRatio,
      shareRatio: bottleneck.policy.shareRatio,
      homeReservedRam: 32,
    };

    await manageFaction(ns, {
      preferredFaction: bottleneck.policy.preferredFaction,
    });

    ns.tprint(`[STATE] ${state.phase} | ${state.reason}`);
    ns.tprint(`[BOTTLENECK] ${bottleneck.bottleneck} | ${bottleneck.reason}`);

    const earlyGameResult = await earlyGameRuntimeCoordinator.runIfEarlyGame();
    ns.print(
      `[EARLY] status=${earlyGameResult.status} ` +
      `profile=${earlyGameResult.profileResolution.selectedProfile?.id ?? "none"} ` +
      `target=${earlyGameResult.targetResult?.selectedTarget ?? "none"} ` +
      `threads=${earlyGameResult.deploymentPlan?.totalThreads ?? 0} ` +
      `rooted=${earlyGameResult.rootedCount} | ${earlyGameResult.explanation}`
    );
    if (earlyGameResult.status !== "normal-runtime-reached") {
      await ns.sleep(60_000);
      continue;
    }

    const allocation = allocateRuntimeRam(ns, policy, MANAGED_SCRIPTS);

    const { moneyTarget, xpTarget } = selectAutopilotTargets(ns);

    const moneyRam = allocation.money.ram;
    const xpRam = allocation.xp.ram;
    const shareRam = allocation.share.ram;

    ns.tprint(
      `[AUTO] money=${moneyTarget} xp=${xpTarget} ` +
      `ram=${moneyRam.toFixed(1)}/${xpRam.toFixed(1)}/${shareRam.toFixed(1)}`
    );

    const prepared = isMoneyTargetPrepared(ns, moneyTarget, 0.95, 1);

    const signature = JSON.stringify({ 
      moneyTarget,
      xpTarget,
      prepared,
      moneyRam: bucket(moneyRam),
      xpRam: bucket(xpRam),
      shareRam: bucket(shareRam),
    });

    if (signature !== lastSignature) {
      ns.tprint(`[AUTO] Reconfiguration detected.`); 

      stopManagedRuntimeScripts(ns, MANAGED_SCRIPTS);

      if (moneyRam > 1) {
        await runMoneyManager(ns, {
          target: moneyTarget,
          ramBudget: allocation.money.budget,
          homeReservedRam: policy.homeReservedRam,
        });
      }

      if (xpRam > 1) {
        await runXpManager(ns, {
          target: xpTarget,
          ramBudget: allocation.xp.budget,
          homeReservedRam: policy.homeReservedRam,
        });
      }

      if (shareRam > 1) {
        await runShareManager(ns, {
          ramBudget: allocation.share.budget,
          homeReservedRam: policy.homeReservedRam,
        });
      }

      lastSignature = signature;
    } else {
      ns.print(`[AUTO] No change, keeping current deployment.`);
    }

    const strategicRecord = await strategicRuntimeCoordinator.runIfDue({
      runState: state.phase,
      bottleneck: bottleneck.bottleneck,
    });
    const readinessRecord = strategicRuntimeReadinessCoordinator.evaluateIfApplicable(
      strategicRecord,
      { runState: state.phase }
    );
    strategicRuntimeReadinessDiagnostics.record(readinessRecord);
    const executionRecord = strategicRuntimeExecutionCoordinator.executeIfApproved(
      strategicRecord,
      readinessRecord
    );
    strategicRuntimeExecutionDiagnostics.record(executionRecord);
    try {
      const historyAppend = strategicRuntimeHistoryStore.append(strategicRecord);
      if (historyAppend.status === "invalid" || historyAppend.status === "failed" || historyAppend.status === "persistence-failed") {
        ns.print(`[STRATEGY][HISTORY][ERROR] status=${historyAppend.status} | ${historyAppend.explanation}`);
      } else if (historyAppend.status !== "skipped") {
        ns.print(`[STRATEGY][HISTORY] status=${historyAppend.status} retained=${historyAppend.retainedCount} dropped=${historyAppend.droppedCount}`);
      }
      const readinessAppend = strategicRuntimeHistoryStore.appendReadiness(readinessRecord);
      if (readinessAppend.status === "invalid" || readinessAppend.status === "failed" || readinessAppend.status === "persistence-failed") {
        ns.print(`[STRATEGY][HISTORY][READINESS][ERROR] status=${readinessAppend.status} | ${readinessAppend.explanation}`);
      }
    } catch (error) {
      ns.print(`[STRATEGY][HISTORY][ERROR] append failed but tactical loop continues | ${error instanceof Error ? error.message : String(error)}`);
    }

    await ns.sleep(60_000);
  }
}

function bucket(value: number): number {
  return Math.floor(value / 128) * 128;
}
