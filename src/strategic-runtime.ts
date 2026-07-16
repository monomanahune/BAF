import type { NS } from "@ns";
import { executePurchasedServerPlan } from "./framework/infrastructure/purchased-server-executor";
import { InfrastructureStrategicExecutionAdapter } from "./framework/infrastructure/infrastructure-strategic-execution-adapter";
import { StrategicRuntimeApprovalPolicyEvaluator } from "./framework/runtime-integration/strategic-runtime-approval-policy";
import { createDefaultStrategicRuntimeApprovalPolicy } from "./framework/runtime-integration/strategic-runtime-approval-model";
import { StrategicRuntimeCoordinator } from "./framework/runtime-integration/strategic-runtime-coordinator";
import { NsStrategicRuntimeDiagnosticsSink } from "./framework/runtime-integration/strategic-runtime-diagnostics";
import { StrategicRuntimeExecutionCoordinator } from "./framework/runtime-integration/strategic-runtime-execution-coordinator";
import { NsStrategicRuntimeExecutionDiagnosticsSink } from "./framework/runtime-integration/strategic-runtime-execution-diagnostics";
import { getStrategicRuntimeHistoryStore } from "./framework/runtime-integration/strategic-runtime-history-singleton";
import { StrategicRuntimeInputAssembler } from "./framework/runtime-integration/strategic-runtime-input-assembler";
import {
  createDefaultStrategicRuntimeConfiguration,
} from "./framework/runtime-integration/strategic-runtime-model";
import { StrategicRuntimeReadinessCoordinator } from "./framework/runtime-integration/strategic-runtime-readiness-coordinator";
import { NsStrategicRuntimeReadinessDiagnosticsSink } from "./framework/runtime-integration/strategic-runtime-readiness-diagnostics";
import { StrategicRuntimeReadinessInputAssembler } from "./framework/runtime-integration/strategic-runtime-readiness-input-assembler";
import {
  createDefaultStrategicRuntimeReadinessConfiguration,
} from "./framework/runtime-integration/strategic-runtime-readiness-model";
import { StrategicRuntimeScheduler } from "./framework/runtime-integration/strategic-runtime-scheduler";
import { StrategicExecutionGateway } from "./framework/strategy/strategic-execution-gateway";
import { StrategicExecutionReadinessEvaluator } from "./framework/strategy/strategic-execution-readiness";
import { createAugmentationTargetPortfolio } from "./framework/augmentations/augmentation-target-portfolio";
import { BitNodeProgressionObjectiveAdvisor } from "./framework/progression/bitnode-progression-objective-advisor";
import {
  createAugmentationMilestone,
  createDestroyWorldDaemonMilestone,
  createFactionInvitationMilestone,
  createFactionReputationMilestone,
  createHackingLevelMilestone,
  createReachWorldDaemonMilestone,
  createResetPreparationMilestone,
} from "./framework/progression/progression-milestone";
import { FUNCTIONAL_RECOVERY_PORTFOLIO } from "./framework/progression/functional-recovery-config";

export async function main(ns: NS): Promise<void> {
  const reputationTarget = Math.max(
    0,
    ...FUNCTIONAL_RECOVERY_PORTFOLIO.targets.map((target) => {
      try {
        return ns.singularity.getAugmentationRepReq(target.name);
      } catch {
        return 0;
      }
    })
  );
  const portfolio = createAugmentationTargetPortfolio({
    id: FUNCTIONAL_RECOVERY_PORTFOLIO.id,
    title: FUNCTIONAL_RECOVERY_PORTFOLIO.title,
    purpose: FUNCTIONAL_RECOVERY_PORTFOLIO.explanation,
    targets: FUNCTIONAL_RECOVERY_PORTFOLIO.targets,
    supportedGoals: ["complete-bitnode"],
    alignedObjectives: ["acquire-augmentations"],
    strategicClass: "progression",
    explanation: FUNCTIONAL_RECOVERY_PORTFOLIO.explanation,
  });
  const configuration = createDefaultStrategicRuntimeConfiguration({
    augmentationPortfolio: portfolio,
    financialReserve: 25_000_000,
  });
  const invitationId = "functional-recovery.faction-access.cybersec";
  const reputationId = "functional-recovery.faction-reputation.cybersec";
  const augmentationId = "functional-recovery.augmentation-portfolio";
  const resetId = "functional-recovery.augmentation-reset";
  const hackingId = "functional-recovery.final-hacking";
  const reachId = "functional-recovery.reach-world-daemon";
  const advisor = new BitNodeProgressionObjectiveAdvisor([
    createFactionInvitationMilestone({
      id: invitationId,
      faction: "CyberSec",
      requirementsKnown: true,
      necessity: "mandatory",
    }),
    createFactionReputationMilestone({
      id: reputationId,
      faction: "CyberSec",
      requiredReputation: reputationTarget,
      prerequisiteIds: [invitationId],
      necessity: "mandatory",
    }),
    createAugmentationMilestone({
      id: augmentationId,
      targetAugmentations: FUNCTIONAL_RECOVERY_PORTFOLIO.targets.map((target) => target.name),
      prerequisiteIds: [reputationId],
      necessity: "mandatory",
    }),
    createResetPreparationMilestone({
      id: resetId,
      prerequisiteIds: [augmentationId],
      necessity: "mandatory",
    }),
    createHackingLevelMilestone({
      id: hackingId,
      prerequisiteIds: [resetId],
      necessity: "progression",
    }),
    createReachWorldDaemonMilestone({
      id: reachId,
      prerequisiteIds: [resetId],
      necessity: "progression",
    }),
    createDestroyWorldDaemonMilestone({
      prerequisiteIds: [hackingId, reachId],
      necessity: "mandatory",
    }),
  ]);
  const coordinator = new StrategicRuntimeCoordinator(
    configuration,
    new StrategicRuntimeScheduler(),
    new StrategicRuntimeInputAssembler(ns, configuration),
    new NsStrategicRuntimeDiagnosticsSink(ns),
    () => Date.now(),
    advisor
  );
  const history = getStrategicRuntimeHistoryStore();
  const readinessConfiguration = createDefaultStrategicRuntimeReadinessConfiguration();
  const readiness = new StrategicRuntimeReadinessCoordinator(
    new StrategicRuntimeReadinessInputAssembler(ns, configuration, readinessConfiguration),
    new StrategicExecutionReadinessEvaluator(),
    readinessConfiguration
  );
  const readinessDiagnostics = new NsStrategicRuntimeReadinessDiagnosticsSink(ns);
  const execution = new StrategicRuntimeExecutionCoordinator(
    createDefaultStrategicRuntimeApprovalPolicy(),
    new StrategicRuntimeApprovalPolicyEvaluator(),
    new StrategicExecutionGateway(),
    new InfrastructureStrategicExecutionAdapter(),
    (plan, options) => executePurchasedServerPlan(ns, plan, options),
    history
  );
  const executionDiagnostics = new NsStrategicRuntimeExecutionDiagnosticsSink(ns);

  while (true) {
    const record = await coordinator.runIfDue({
      runState: "functional-recovery",
      bottleneck: null,
    });
    const readinessRecord = readiness.evaluateIfApplicable(record, {
      runState: "functional-recovery",
    });
    readinessDiagnostics.record(readinessRecord);
    executionDiagnostics.record(execution.executeIfApproved(record, readinessRecord));
    history.append(record);
    history.appendReadiness(readinessRecord);
    await ns.sleep(60_000);
  }
}
