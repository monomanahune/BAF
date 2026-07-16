import type { NS } from "@ns";
import { AugmentationObserver } from "../augmentations/augmentation-observer";
import { AugmentationStrategicOpportunityEvaluator } from "../augmentations/augmentation-opportunity-evaluator";
import {
  BITBURNER_3_0_1_PRICING_DEFAULTS,
  getBitburner301StandardPurchaseMultiplier,
} from "../augmentations/augmentation-pricing-model";
import { AugmentationRepository } from "../augmentations/augmentation-repository";
import { getAllServers } from "../common/network";
import { InfrastructureStrategicOpportunityEvaluator } from "../infrastructure/infrastructure-strategic-opportunity-evaluator";
import {
  freezeBitNodeProgressionSnapshot,
  type BitNodeProgressionSnapshot,
} from "../progression/bitnode-progression-snapshot";
import type { StrategicEvaluationContext } from "../strategy/strategic-decision";
import type { StrategicOpportunityEvaluator } from "../strategy/strategic-evaluator";
import type {
  StrategicRuntimeConfiguration,
  StrategicRuntimeInputBundle,
  StrategicRuntimeIssue,
} from "./strategic-runtime-model";
import { strategicRuntimeIssue } from "./strategic-runtime-model";

const WORLD_DAEMON = "w0r1d_d43m0n";

export interface StrategicRuntimeInputAssemblerOptions {
  readonly runState: string | null;
  readonly bottleneck: string | null;
  readonly assembledAt: number;
}

export class StrategicRuntimeInputAssembler {
  constructor(
    private readonly ns: NS,
    private readonly configuration: StrategicRuntimeConfiguration
  ) {}

  assemble(options: StrategicRuntimeInputAssemblerOptions): StrategicRuntimeInputBundle {
    try {
      return this.assembleSafely(options);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return freezeBundle({
        assembledAt: options.assembledAt,
        status: "failed",
        goal: this.configuration.goal,
        progressionSnapshot: null,
        strategicContext: null,
        runState: options.runState,
        bottleneck: options.bottleneck,
        infrastructureEnabled: false,
        augmentationObservationStatus: null,
        augmentationSnapshot: null,
        augmentationPortfolio: this.configuration.augmentationPortfolio ?? null,
        opportunityEvaluators: [],
        readinessSnapshotSupplied: false,
        warnings: [],
        errors: [strategicRuntimeIssue("input-assembly-failed", message)],
        explanation: `Strategic runtime input assembly failed: ${message}`,
      });
    }
  }

  private assembleSafely(options: StrategicRuntimeInputAssemblerOptions): StrategicRuntimeInputBundle {
    const warnings: StrategicRuntimeIssue[] = [];
    const errors: StrategicRuntimeIssue[] = [];
    const goal = this.configuration.goal;

    if (!goal) {
      return freezeBundle({
        assembledAt: options.assembledAt,
        status: "invalid",
        goal: null,
        progressionSnapshot: null,
        strategicContext: null,
        runState: options.runState,
        bottleneck: options.bottleneck,
        infrastructureEnabled: false,
        augmentationObservationStatus: null,
        augmentationSnapshot: null,
        augmentationPortfolio: this.configuration.augmentationPortfolio ?? null,
        opportunityEvaluators: [],
        readinessSnapshotSupplied: false,
        warnings,
        errors: [strategicRuntimeIssue("missing-strategic-goal", "Strategic runtime requires an explicit configured goal.")],
        explanation: "Strategic runtime input is invalid because no explicit goal is configured.",
      });
    }

    const progressionSnapshot = createProgressionSnapshot(
      this.ns,
      this.configuration,
      options.runState,
      options.assembledAt,
      warnings
    );
    const context = createEvaluationContext(this.ns, this.configuration, goal, options.runState);
    const evaluators: StrategicOpportunityEvaluator[] = [
      new InfrastructureStrategicOpportunityEvaluator(this.ns),
    ];
    let augmentationObservationStatus = null;
    let augmentationSnapshot = null;

    if (this.configuration.augmentationPortfolio) {
      const observation = new AugmentationObserver(new AugmentationRepository(this.ns)).observe({
        observedAt: options.assembledAt,
      });
      augmentationObservationStatus = observation.status;
      augmentationSnapshot = observation.snapshot;

      for (const warning of observation.warnings) {
        warnings.push(strategicRuntimeIssue("augmentation-observation-warning", warning.message, warning.subject));
      }

      for (const error of observation.errors) {
        warnings.push(strategicRuntimeIssue("augmentation-observation-error", error.message, error.subject));
      }

      if (observation.snapshot) {
        evaluators.push(new AugmentationStrategicOpportunityEvaluator({
          snapshot: observation.snapshot,
          portfolio: this.configuration.augmentationPortfolio,
          pricing: Object.freeze({
            ...BITBURNER_3_0_1_PRICING_DEFAULTS,
            standardPurchaseMultiplier: getBitburner301StandardPurchaseMultiplier(getSourceFile11Level(this.ns)),
          }),
        }));
      } else {
        warnings.push(strategicRuntimeIssue(
          "augmentation-evaluator-skipped",
          `Augmentation evaluator skipped because observation status is ${observation.status}.`
        ));
      }
    } else {
      warnings.push(strategicRuntimeIssue(
        "augmentation-portfolio-absent",
        "Augmentation evaluator omitted because no explicit runtime portfolio is configured."
      ));
    }

    const snapshotAge = progressionSnapshot.observedAt === undefined
      ? null
      : options.assembledAt - progressionSnapshot.observedAt;
    const stale = snapshotAge !== null && snapshotAge > this.configuration.schedule.maximumInputAgeMs;
    const status = stale
      ? "stale"
      : errors.length > 0
        ? "unavailable"
        : warnings.length > 0
          ? "partial"
          : "complete";

    return freezeBundle({
      assembledAt: options.assembledAt,
      status,
      goal,
      progressionSnapshot,
      strategicContext: context,
      runState: options.runState,
      bottleneck: options.bottleneck,
      infrastructureEnabled: true,
      augmentationObservationStatus,
      augmentationSnapshot,
      augmentationPortfolio: this.configuration.augmentationPortfolio ?? null,
      opportunityEvaluators: evaluators,
      readinessSnapshotSupplied: false,
      warnings,
      errors: stale
        ? [strategicRuntimeIssue("stale-progression-snapshot", `Progression snapshot age ${snapshotAge}ms exceeds ${this.configuration.schedule.maximumInputAgeMs}ms.`)]
        : errors,
      explanation: stale
        ? "Strategic runtime input is stale."
        : `Strategic runtime input assembled with ${evaluators.length} evaluator(s).`,
    });
  }
}

function createProgressionSnapshot(
  ns: NS,
  configuration: StrategicRuntimeConfiguration,
  runState: string | null,
  observedAt: number,
  warnings: StrategicRuntimeIssue[]
): Readonly<BitNodeProgressionSnapshot> {
  const servers = safeRead(() => getAllServers(ns), [], warnings, "network-scan-failed");
  const worldDaemonReachable = servers.includes(WORLD_DAEMON);
  const server = worldDaemonReachable ? safeRead(() => ns.getServer(WORLD_DAEMON), undefined, warnings, "world-daemon-observation-failed") : undefined;
  const singularity = (ns as unknown as { singularity?: Partial<NS["singularity"]> }).singularity;
  const installed = typeof singularity?.getOwnedAugmentations === "function"
    ? singularity.getOwnedAugmentations(false)
    : undefined;
  const ownedIncludingQueued = typeof singularity?.getOwnedAugmentations === "function"
    ? singularity.getOwnedAugmentations(true)
    : undefined;
  const portfolioFactions = configuration.augmentationPortfolio
    ? [...new Set(configuration.augmentationPortfolio.targets.flatMap((target) => target.acceptableFactions ?? []))].sort()
    : [];
  const factionReputation = typeof singularity?.getFactionRep === "function"
    ? Object.fromEntries(portfolioFactions.map((faction) => [
        faction,
        safeRead(
          () => singularity.getFactionRep?.(faction as never) ?? 0,
          0,
          warnings,
          `faction-reputation-unavailable:${faction}`
        ),
      ]))
    : undefined;
  const targetNames = configuration.augmentationPortfolio?.targets.map((target) => target.name) ?? [];
  const acquired = new Set(ownedIncludingQueued ?? []);
  const queued = installed && ownedIncludingQueued
    ? ownedIncludingQueued.filter((augmentation) => !installed.includes(augmentation))
    : undefined;

  return freezeBitNodeProgressionSnapshot({
    bitNode: safeRead(() => ns.getResetInfo().currentNode, undefined, warnings, "reset-info-unavailable"),
    runState: runState ?? undefined,
    hackingLevel: safeRead(() => ns.getHackingLevel(), undefined, warnings, "hacking-level-unavailable"),
    joinedFactions: safeRead(() => ns.getPlayer().factions, undefined, warnings, "player-factions-unavailable"),
    availableFactionInvitations: typeof singularity?.checkFactionInvitations === "function"
      ? singularity.checkFactionInvitations()
      : undefined,
    factionReputation,
    ownedAugmentations: installed,
    queuedAugmentations: queued,
    resetReady: targetNames.length > 0 &&
      targetNames.every((name) => acquired.has(name)) &&
      Boolean(queued && queued.length > 0),
    worldDaemonReachable,
    worldDaemonRequiredHackingLevel: worldDaemonReachable
      ? safeRead(() => ns.getServerRequiredHackingLevel(WORLD_DAEMON), undefined, warnings, "world-daemon-required-hacking-unavailable")
      : undefined,
    worldDaemonRooted: server?.hasAdminRights,
    worldDaemonBackdoored: server?.backdoorInstalled,
    worldDaemonDestroyed: undefined,
    unknownFacts: [
      "worldDaemonDestroyed is not observable from runtime integration v1.",
      ...(worldDaemonReachable ? [] : ["WorldDaemon is not currently visible in the network scan."]),
      ...(typeof singularity?.checkFactionInvitations === "function" ? [] : ["faction invitations require Singularity access."]),
      ...(typeof singularity?.getOwnedAugmentations === "function" ? [] : ["owned augmentations require Singularity access."]),
    ],
    observedAt,
  });
}

function createEvaluationContext(
  ns: NS,
  configuration: StrategicRuntimeConfiguration,
  goal: StrategicEvaluationContext["strategicGoal"],
  runState: string | null
): StrategicEvaluationContext {
  return Object.freeze({
    availableMoney: ns.getServerMoneyAvailable("home"),
    financialReserve: configuration.financialReserve,
    horizonSeconds: configuration.horizonSeconds,
    tacticalPhase: runState ?? undefined,
    strategicGoal: goal,
  });
}

function safeRead<T>(
  read: () => T,
  fallback: T,
  warnings: StrategicRuntimeIssue[],
  code: string
): T {
  try {
    return read();
  } catch (error) {
    warnings.push(strategicRuntimeIssue(code, error instanceof Error ? error.message : String(error)));
    return fallback;
  }
}

function getSourceFile11Level(ns: NS): number {
  try {
    return ns.getResetInfo().ownedSF.get(11) ?? 0;
  } catch {
    return 0;
  }
}

function freezeBundle(input: StrategicRuntimeInputBundle): StrategicRuntimeInputBundle {
  return Object.freeze({
    ...input,
    opportunityEvaluators: Object.freeze([...input.opportunityEvaluators]),
    warnings: Object.freeze([...input.warnings].sort(compareIssues)),
    errors: Object.freeze([...input.errors].sort(compareIssues)),
  });
}

function compareIssues(a: StrategicRuntimeIssue, b: StrategicRuntimeIssue): number {
  return [a.code, a.subject ?? "", a.message].join("|")
    .localeCompare([b.code, b.subject ?? "", b.message].join("|"));
}
