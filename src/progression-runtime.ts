import type { FactionName, NS } from "@ns";
import { AugmentationObserver } from "./framework/augmentations/augmentation-observer";
import { AugmentationRepository } from "./framework/augmentations/augmentation-repository";
import { AugmentationPurchasePlanner } from "./framework/augmentations/augmentation-purchase-planner";
import {
  BITBURNER_3_0_1_PRICING_DEFAULTS,
  getBitburner301StandardPurchaseMultiplier,
} from "./framework/augmentations/augmentation-pricing-model";
import { executeAugmentationPurchasePlan } from "./framework/augmentations/augmentation-purchase-executor";
import {
  assessAugmentationReset,
  installAugmentations,
} from "./framework/augmentations/augmentation-reset";
import { runRootEngine } from "./framework/engines/root-engine";
import { getAllServers } from "./framework/common/network";
import {
  ACCESS_PROGRAMS,
  executeAccessProgramPlan,
  observeAccessPrograms,
  planAccessPrograms,
} from "./framework/progression/access-program";
import {
  executeFactionAccessPlan,
  executeFactionProgressionPlan,
  planFactionAccess,
  planFactionWork,
} from "./framework/progression/faction-access";
import {
  FUNCTIONAL_RECOVERY_FINANCIAL_RESERVE,
  FUNCTIONAL_RECOVERY_PORTFOLIO,
  FUNCTIONAL_RECOVERY_RESTART_SCRIPT,
} from "./framework/progression/functional-recovery-config";
import { resolveRunProgressionCycle } from "./framework/progression/run-progression-cycle";

export async function main(ns: NS): Promise<void> {
  const liveInstall = ns.args.some((argument) => String(argument) === "--live-install");

  while (true) {
    try {
      await runProgressionCycle(ns, liveInstall);
    } catch (error) {
      ns.print(`[PROGRESSION][ERROR] ${error instanceof Error ? error.message : String(error)}`);
    }
    await ns.sleep(60_000);
  }
}

async function runProgressionCycle(ns: NS, liveInstall: boolean): Promise<void> {
  const accessObservation = observeAccessPrograms(ns);
  const accessPlan = planAccessPrograms(
    accessObservation,
    FUNCTIONAL_RECOVERY_FINANCIAL_RESERVE,
    ACCESS_PROGRAMS
  );
  const portfolio = FUNCTIONAL_RECOVERY_PORTFOLIO;
  const factionAccess = planFactionAccess(ns, portfolio.id);
  const ownership = observeOwnership(ns);
  const portfolioSatisfied = portfolio.targets.every((target) => ownership.all.includes(target.name));
  const purchasedCount = ownership.queued.length;
  const reputation = observePortfolioReputation(ns);
  if (reputation.satisfied) stopSatisfiedFactionWork(ns);
  const currentWork = ns.singularity.getCurrentWork();
  const resetAssessment = assessAugmentationReset(purchasedCount, {
    minimumPurchasedCount: Math.min(2, portfolio.targets.length),
    mandatoryPortfolioSatisfied: portfolioSatisfied,
    reputationWorkStillProfitable: false,
    affordableTargetsRemaining: !portfolioSatisfied,
    productiveMoneyPerSecond: 0,
    productiveXpPerSecond: 0,
    minimumRunAgeMs: 0,
    runAgeMs: Math.max(0, Date.now() - ns.getResetInfo().lastAugReset),
    bootstrapReady: ns.fileExists(FUNCTIONAL_RECOVERY_RESTART_SCRIPT, "home"),
    restartScript: FUNCTIONAL_RECOVERY_RESTART_SCRIPT,
    incompatibleOperationActive: currentWork !== null,
  });
  const progression = resolveRunProgressionCycle({
    accessPrograms: accessObservation,
    requiredPrograms: ACCESS_PROGRAMS,
    relevantFactionsJoined: factionAccess.status === "completed",
    relevantFactionInvited: factionAccess.invitationAvailable,
    factionReputationSatisfied: reputation.satisfied,
    augmentationPortfolioSatisfied: portfolioSatisfied,
    purchasedAugmentationCount: purchasedCount,
    resetReady: resetAssessment.status === "ready-to-install",
    productiveRuntime: hasProductiveRuntime(ns),
    blockers: [
      ...accessPlan.blockers,
      ...(factionAccess.status === "completed" ? [] : [factionAccess.explanation]),
      ...reputation.blockers,
      ...resetAssessment.blockers,
    ],
  });

  ns.print(`[PHASE] ${progression.phase}`);
  ns.print(`[PROGRESSION] objective=${progression.currentObjective}`);

  if (progression.phase === "access-capability") {
    const execution = executeAccessProgramPlan(ns, accessPlan);
    const rooted = execution.status === "completed" || execution.status === "partial"
      ? runRootEngine(ns)
      : 0;
    ns.print(`[NEXT] access=${execution.status} spent=${execution.spent} newly-rooted=${rooted} | ${accessPlan.explanation}`);
    return;
  }

  if (progression.phase === "faction-access") {
    const execution = await executeFactionAccessPlan(ns, factionAccess);
    ns.print(`[NEXT] faction-access=${execution.status} backdoor=${execution.backdoorInstalled} joined=${execution.factionJoined} home=${execution.returnedHome}`);
    return;
  }

  if (progression.phase === "faction-reputation") {
    if (!reputation.faction || reputation.target <= 0) {
      ns.print(`[NEXT] ${reputation.blockers[0] ?? "Faction reputation target unavailable."}`);
      return;
    }
    const plan = planFactionWork(ns, reputation.faction, reputation.target);
    const started = executeFactionProgressionPlan(ns, plan);
    ns.print(`[PROGRESSION] faction=${plan.faction} rep=${plan.currentReputation}/${plan.targetReputation}`);
    ns.print(`[NEXT] faction-work=${plan.status} started=${started} | ${plan.explanation}`);
    return;
  }

  if (progression.phase === "augmentation-acquisition") {
    await executePortfolioPurchases(ns);
    return;
  }

  if (progression.phase === "installation-and-restart") {
    const installation = installAugmentations(
      ns,
      resetAssessment,
      FUNCTIONAL_RECOVERY_RESTART_SCRIPT,
      liveInstall
    );
    ns.print(`[NEXT] installation=${installation.status} restart=${installation.restartScript} | ${installation.explanation}`);
    return;
  }

  ns.print(`[NEXT] ${progression.nextAction} | ${progression.blockers[0] ?? progression.explanation}`);
}

async function executePortfolioPurchases(ns: NS): Promise<void> {
  const observedAt = Date.now();
  const observation = new AugmentationObserver(new AugmentationRepository(ns)).observe({ observedAt });
  if (!observation.snapshot) {
    ns.print(`[NEXT] augmentation observation ${observation.status}: ${observation.explanation}`);
    return;
  }
  const planResult = new AugmentationPurchasePlanner().plan(observation.snapshot, {
    snapshotObservedAt: observation.snapshot.observedAt,
    targets: FUNCTIONAL_RECOVERY_PORTFOLIO.targets,
    availableMoney: ns.getServerMoneyAvailable("home"),
    financialReserve: FUNCTIONAL_RECOVERY_FINANCIAL_RESERVE,
    pricing: Object.freeze({
      ...BITBURNER_3_0_1_PRICING_DEFAULTS,
      standardPurchaseMultiplier: getBitburner301StandardPurchaseMultiplier(
        ns.getResetInfo().ownedSF.get(11) ?? 0
      ),
    }),
  });
  if (!planResult.plan || planResult.status !== "planned") {
    ns.print(`[NEXT] augmentation-plan=${planResult.status} | ${planResult.explanation}`);
    return;
  }
  const execution = executeAugmentationPurchasePlan(ns, planResult.plan, {
    maximumPlanAgeMs: 30_000,
    abortOnFailure: true,
    dryRun: false,
  });
  ns.print(`[NEXT] augmentation-purchase=${execution.status} spent=${execution.actualSpend} actions=${execution.actions.length}`);
}

function observeOwnership(ns: NS): { installed: string[]; all: string[]; queued: string[] } {
  const installed = ns.singularity.getOwnedAugmentations(false).map(String);
  const all = ns.singularity.getOwnedAugmentations(true).map(String);
  const counts = new Map<string, number>();
  for (const name of installed) counts.set(name, (counts.get(name) ?? 0) + 1);
  const queued: string[] = [];
  for (const name of all) {
    const count = counts.get(name) ?? 0;
    if (count > 0) counts.set(name, count - 1);
    else queued.push(name);
  }
  return { installed, all, queued };
}

function observePortfolioReputation(ns: NS): {
  faction: string | null;
  target: number;
  satisfied: boolean;
  blockers: string[];
} {
  const joined = ns.getPlayer().factions.map(String);
  const requirements: { faction: string; target: number; current: number }[] = [];
  const blockers: string[] = [];

  for (const target of FUNCTIONAL_RECOVERY_PORTFOLIO.targets) {
    const faction = target.acceptableFactions?.find((name) => joined.includes(name));
    if (!faction) {
      blockers.push(`No joined acceptable faction for ${target.name}.`);
      continue;
    }
    try {
      requirements.push({
        faction,
        target: ns.singularity.getAugmentationRepReq(target.name),
        current: ns.singularity.getFactionRep(faction as FactionName),
      });
    } catch (error) {
      blockers.push(`${target.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  const unsatisfied = requirements
    .filter((entry) => entry.current < entry.target)
    .sort((a, b) => b.target - b.current - (a.target - a.current) || a.faction.localeCompare(b.faction));
  const selected = unsatisfied[0] ?? null;
  return {
    faction: selected?.faction ?? null,
    target: selected?.target ?? 0,
    satisfied: blockers.length === 0 && unsatisfied.length === 0,
    blockers,
  };
}

function hasProductiveRuntime(ns: NS): boolean {
  const productiveScripts = new Set([
    "loop.js",
    "farm.js",
    "farm-xp.js",
    "hack-once.js",
    "grow-once.js",
    "weaken-once.js",
  ]);
  return getAllServers(ns).some((host) =>
    ns.hasRootAccess(host) && ns.ps(host).some((process) => productiveScripts.has(process.filename))
  );
}

function stopSatisfiedFactionWork(ns: NS): void {
  const current = ns.singularity.getCurrentWork();
  if (!current) return;
  const serialized = JSON.stringify(current);
  if (FUNCTIONAL_RECOVERY_PORTFOLIO.targets.some((target) =>
    target.acceptableFactions?.some((faction) => serialized.includes(faction))
  )) {
    ns.singularity.stopAction();
  }
}
