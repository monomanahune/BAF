import type { NS } from "@ns";
import type { InfrastructureReport } from "../managers/infrastructure-manager";
import {
  type StrategicEvaluationContext,
  type StrategicOpportunity,
} from "../strategy/strategic-decision";
import type {
  StrategicEvaluationResult,
  StrategicOpportunityEvaluator,
} from "../strategy/strategic-evaluator";
import { analyzeInfrastructureUpgrades } from "./infrastructure-upgrade-analyzer";
import { getPurchasedServerPlanFingerprint } from "./purchased-server-plan-fingerprint";
import { planPurchasedServers, type PurchasedServerPlan } from "./purchased-server-planner";

export interface InfrastructureStrategicOpportunity extends StrategicOpportunity {
  availableMoney: number;
  reserveRequired: number;
  spendableBudget: number;
  planCost: number;
  affordable: boolean;
  currentPurchasedRam: number;
  projectedPurchasedRam: number;
  currentTotalRootedRam: number;
  projectedTotalRootedRam: number;
  netRamGain: number;
  relativeCapacityIncrease: number;
  ramEfficiency: number;
  scope: "purchased-servers";
  plan: PurchasedServerPlan;
  planFingerprint: string;
}

export interface InfrastructureStrategicOpportunityEvaluation {
  evaluatorId: string;
  report: InfrastructureReport;
  availableMoney: number;
  requiredReserve: number;
  spendableBudget: number;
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

  evaluate(context: StrategicEvaluationContext): StrategicEvaluationResult {
    const evaluation = this.evaluateInfrastructureOpportunities(context);

    if (evaluation.opportunities.length === 0) {
      return {
        evaluatorId: this.id,
        domain: this.domain,
        status: "no-opportunity",
        executableOpportunities: [],
        theoreticalOpportunities: [],
        skippedReason: evaluation.skippedReason,
        diagnostic: evaluation.skippedReason ?? "No infrastructure opportunity is available.",
        errors: [],
      };
    }

    return {
      evaluatorId: this.id,
      domain: this.domain,
      status: "completed",
      executableOpportunities: evaluation.opportunities.filter((opportunity) => opportunity.affordable),
      theoreticalOpportunities: evaluation.opportunities.filter((opportunity) => !opportunity.affordable),
      skippedReason: null,
      diagnostic: `Produced ${evaluation.opportunities.length} infrastructure opportunity.`,
      errors: [],
    };
  }

  evaluateInfrastructureOpportunities(
    context: StrategicEvaluationContext
  ): InfrastructureStrategicOpportunityEvaluation {
    const report = buildInfrastructureReport(this.ns);
    const requiredReserve = Math.max(0, context.financialReserve);
    const spendableBudget = calculateSpendableBudget(context.availableMoney, requiredReserve);
    const purchasedServerPlan = planPurchasedServers(this.ns, {
      budget: spendableBudget,
      reserve: 0,
      recommendations: report.upgradeOptions,
    });

    if (purchasedServerPlan.steps.length === 0 || purchasedServerPlan.netRamGain <= 0) {
      return {
        evaluatorId: this.id,
        report,
        availableMoney: context.availableMoney,
        requiredReserve,
        spendableBudget,
        purchasedServerPlan,
        opportunities: [],
        skippedReason: purchasedServerPlan.reason,
      };
    }

    return {
      evaluatorId: this.id,
      report,
      availableMoney: context.availableMoney,
      requiredReserve,
      spendableBudget,
      purchasedServerPlan,
      opportunities: [
        createPurchasedServerOpportunity(
          report,
          purchasedServerPlan,
          context,
          requiredReserve,
          spendableBudget
        ),
      ],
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
  context: StrategicEvaluationContext,
  requiredReserve: number,
  spendableBudget: number
): InfrastructureStrategicOpportunity {
  const affordable = plan.totalCost <= spendableBudget;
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
    strategicClass: "investment",
    objectives: [
      "increase-compute-capacity",
      "increase-money-income",
      "increase-hacking-level",
    ],
    efficiencyMetrics: [
      {
        type: "ram-gain-per-money",
        value: plan.efficiency,
        unit: "GB-per-dollar",
        horizonSeconds: context.horizonSeconds,
        explanation: "Net purchased-server RAM gained per dollar spent by the plan.",
      },
    ],
    reason:
      `Purchased server plan adds ${formatRam(plan.netRamGain)} RAM ` +
      `for ${plan.steps.length} action(s).`,
    availableMoney: context.availableMoney,
    reserveRequired: requiredReserve,
    spendableBudget,
    planCost: plan.totalCost,
    affordable,
    currentPurchasedRam: plan.currentPurchasedRam,
    projectedPurchasedRam: plan.projectedPurchasedRam,
    currentTotalRootedRam: report.totalRootedRam,
    projectedTotalRootedRam,
    netRamGain: plan.netRamGain,
    relativeCapacityIncrease,
    ramEfficiency: plan.efficiency,
    scope: "purchased-servers",
    plan,
    planFingerprint: getPurchasedServerPlanFingerprint(plan),
  };
}

function calculateSpendableBudget(availableMoney: number, requiredReserve: number): number {
  return Math.max(0, availableMoney - requiredReserve);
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
