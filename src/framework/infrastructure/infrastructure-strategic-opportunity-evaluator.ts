import type { NS } from "@ns";
import type { InfrastructureReport } from "../managers/infrastructure-manager";
import {
  type StrategicEvaluationContext,
  type StrategicOpportunity,
} from "../strategy";
import type { StrategicOpportunityEvaluator } from "../strategy/strategic-evaluator";
import { analyzeInfrastructureUpgrades } from "./infrastructure-upgrade-analyzer";
import { planPurchasedServers, type PurchasedServerPlan } from "./purchased-server-planner";

export interface InfrastructureStrategicOpportunity extends StrategicOpportunity {
  reserveRequired: number;
  affordable: boolean;
  currentPurchasedRam: number;
  projectedPurchasedRam: number;
  currentTotalRootedRam: number;
  projectedTotalRootedRam: number;
  netRamGain: number;
  relativeCapacityIncrease: number;
  ramEfficiency: number;
  scope: "purchased-servers";
}

export interface InfrastructureStrategicOpportunityEvaluation {
  evaluatorId: string;
  report: InfrastructureReport;
  purchasedServerPlan: PurchasedServerPlan;
  opportunities: InfrastructureStrategicOpportunity[];
  skippedReason: string | null;
}

export class InfrastructureStrategicOpportunityEvaluator
  implements StrategicOpportunityEvaluator
{
  readonly id = "infrastructure-strategic-opportunity-evaluator";
  readonly domain = "infrastructure" as const;

  constructor(private readonly ns: NS) {}

  evaluateOpportunities(context: StrategicEvaluationContext): StrategicOpportunity[] {
    return this.evaluateInfrastructureOpportunities(context).opportunities;
  }

  evaluateInfrastructureOpportunities(
    context: StrategicEvaluationContext
  ): InfrastructureStrategicOpportunityEvaluation {
    const report = buildInfrastructureReport(this.ns);
    const purchasedServerPlan = planPurchasedServers(this.ns, {
      budget: context.availableMoney,
      reserve: 0,
      recommendations: report.upgradeOptions,
    });

    if (purchasedServerPlan.steps.length === 0 || purchasedServerPlan.netRamGain <= 0) {
      return {
        evaluatorId: this.id,
        report,
        purchasedServerPlan,
        opportunities: [],
        skippedReason: purchasedServerPlan.reason,
      };
    }

    return {
      evaluatorId: this.id,
      report,
      purchasedServerPlan,
      opportunities: [createPurchasedServerOpportunity(report, purchasedServerPlan, context)],
      skippedReason: null,
    };
  }
}

function buildInfrastructureReport(ns: NS): InfrastructureReport {
  const analysis = analyzeInfrastructureUpgrades(ns);

  return {
    rootedServers: analysis.rootedServerCount,
    purchasedServers: analysis.purchasedServerCount,
    purchasedServerRam: analysis.purchasedServerRam,
    homeRam: analysis.homeRam,
    totalRootedRam: analysis.totalRootedRam,
    upgradeOptions: analysis.options,
    recommendation: analysis.recommendation,
  };
}

function createPurchasedServerOpportunity(
  report: InfrastructureReport,
  plan: PurchasedServerPlan,
  context: StrategicEvaluationContext
): InfrastructureStrategicOpportunity {
  const affordable = context.availableMoney - plan.totalCost >= context.financialReserve;
  const projectedTotalRootedRam = report.totalRootedRam + plan.netRamGain;
  const relativeCapacityIncrease = calculateRelativeIncrease(
    report.totalRootedRam,
    projectedTotalRootedRam
  );

  return {
    id: "infrastructure:purchased-servers",
    domain: "infrastructure",
    title: "Invest in purchased server capacity",
    cost: plan.totalCost,
    expectedValue: plan.netRamGain,
    horizonSeconds: context.horizonSeconds,
    impact: {
      ramGain: plan.netRamGain,
    },
    reason:
      `Purchased server plan adds ${formatRam(plan.netRamGain)} RAM ` +
      `for ${plan.steps.length} action(s).`,
    reserveRequired: context.financialReserve,
    affordable,
    currentPurchasedRam: plan.currentPurchasedRam,
    projectedPurchasedRam: plan.projectedPurchasedRam,
    currentTotalRootedRam: report.totalRootedRam,
    projectedTotalRootedRam,
    netRamGain: plan.netRamGain,
    relativeCapacityIncrease,
    ramEfficiency: plan.efficiency,
    scope: "purchased-servers",
  };
}

function calculateRelativeIncrease(current: number, projected: number): number {
  if (current <= 0) {
    return projected > 0 ? 1 : 0;
  }

  return (projected - current) / current;
}

function formatRam(ram: number): string {
  if (ram >= 1024) {
    return `${(ram / 1024).toFixed(1)}TB`;
  }

  return `${ram.toFixed(1)}GB`;
}
