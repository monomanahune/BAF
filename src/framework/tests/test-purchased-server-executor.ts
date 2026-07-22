import type { NS } from "@ns";
import {
  executePurchasedServerPlan,
  type PurchasedServerExecutionOptions,
} from "../infrastructure/purchased-server-executor";
import type {
  PurchasedServerPlan,
  PurchasedServerPlanStep,
} from "../infrastructure/purchased-server-planner";

export async function main(ns: NS): Promise<void> {
  runDryRunTest();
  runSuccessfulBuyTest();
  runBuyWithoutBudgetTest();
  runHostnameConflictTest();
  runSuccessfulReplacementTest();
  runReplacementWithoutGainTest();
  runPartialExecutionTest();
  runAbortOnFirstFailureTest();
  runReserveValidationTest();
  runChangedCostValidationTest();
  ns.tprint("Purchased server executor regression test passed.");
}

function runDryRunTest(): void {
  const fakeNs = createExecutorNs({ money: 100_000 });
  const result = executePurchasedServerPlan(fakeNs, createPlan([buy(8)]), defaultOptions({ dryRun: true }));

  if (result.status !== "dry-run" || result.actionsSkipped !== 1) {
    throw new Error(`Expected dry-run skip, got ${result.status}.`);
  }

  if (fakeNs.cloud.getServerNames().length !== 0) {
    throw new Error("Dry-run must not create servers.");
  }
}

function runSuccessfulBuyTest(): void {
  const fakeNs = createExecutorNs({ money: 100_000 });
  const result = executePurchasedServerPlan(fakeNs, createPlan([buy(8)]), defaultOptions());

  if (result.status !== "completed" || result.actionsSucceeded !== 1) {
    throw new Error(`Expected completed buy, got ${result.status}.`);
  }

  if (!fakeNs.serverExists("pserv-01") || fakeNs.getServerMaxRam("pserv-01") !== 8) {
    throw new Error("Expected pserv-01 to exist with 8GB RAM.");
  }

  if (result.amountSpent !== 8_000 || result.ramGained !== 8) {
    throw new Error("Expected buy result to record real cost and RAM gain.");
  }
}

function runBuyWithoutBudgetTest(): void {
  const fakeNs = createExecutorNs({ money: 7_999 });
  const result = executePurchasedServerPlan(fakeNs, createPlan([buy(8)]), defaultOptions());

  if (result.status !== "failed" || result.actionsFailed !== 1) {
    throw new Error("Expected buy to fail before execution when budget is unavailable.");
  }

  if (fakeNs.cloud.getServerNames().length !== 0) {
    throw new Error("Budget validation failure must not create servers.");
  }
}

function runHostnameConflictTest(): void {
  const fakeNs = createExecutorNs({
    money: 100_000,
    servers: { "pserv-01": 8 },
  });
  const result = executePurchasedServerPlan(fakeNs, createPlan([buy(8)]), defaultOptions());

  if (result.status !== "failed" || !result.errors.some((error) => error.includes("already exists"))) {
    throw new Error("Expected hostname conflict validation failure.");
  }
}

function runSuccessfulReplacementTest(): void {
  const fakeNs = createExecutorNs({
    money: 100_000,
    servers: { "pserv-a": 2 },
  });
  const result = executePurchasedServerPlan(
    fakeNs,
    createPlan([replace("pserv-a", 8)]),
    defaultOptions()
  );

  if (result.status !== "completed" || result.actionsSucceeded !== 1) {
    throw new Error(`Expected completed replacement, got ${result.status}.`);
  }

  if (!fakeNs.serverExists("pserv-a") || fakeNs.getServerMaxRam("pserv-a") !== 8) {
    throw new Error("Expected replacement to upgrade pserv-a to 8GB RAM.");
  }

  if (!fakeNs.wasKilled("pserv-a")) {
    throw new Error("Expected replacement to stop scripts before upgrade.");
  }

  if (result.amountSpent !== 6_000 || result.ramGained !== 6) {
    throw new Error("Expected replacement to record upgrade cost and net RAM gain.");
  }
}

function runReplacementWithoutGainTest(): void {
  const fakeNs = createExecutorNs({
    money: 100_000,
    servers: { "pserv-a": 8 },
  });
  const result = executePurchasedServerPlan(
    fakeNs,
    createPlan([replace("pserv-a", 8)]),
    defaultOptions()
  );

  if (result.status !== "failed" || !result.errors.some((error) => error.includes("positive gain"))) {
    throw new Error("Expected replacement without gain to be refused.");
  }
}

function runPartialExecutionTest(): void {
  const fakeNs = createExecutorNs({
    money: 100_000,
    failPurchases: new Set(["pserv-02"]),
  });
  const result = executePurchasedServerPlan(
    fakeNs,
    createPlan([buy(4), buy(4), buy(4)]),
    defaultOptions()
  );

  if (result.status !== "partially-completed") {
    throw new Error(`Expected partial execution, got ${result.status}.`);
  }

  if (result.actionsSucceeded !== 2 || result.actionsFailed !== 1) {
    throw new Error("Expected two successful buys and one failed buy.");
  }
}

function runAbortOnFirstFailureTest(): void {
  const fakeNs = createExecutorNs({
    money: 100_000,
    failPurchases: new Set(["pserv-02"]),
  });
  const result = executePurchasedServerPlan(
    fakeNs,
    createPlan([buy(4), buy(4), buy(4)]),
    defaultOptions({ abortOnFirstFailure: true })
  );

  if (result.status !== "partially-completed") {
    throw new Error(`Expected partial execution with abort, got ${result.status}.`);
  }

  if (result.actionsSucceeded !== 1 || result.actionsFailed !== 1 || result.actionsSkipped !== 1) {
    throw new Error("Expected abort to skip remaining actions after first failure.");
  }
}

function runReserveValidationTest(): void {
  const fakeNs = createExecutorNs({ money: 12_000 });
  const result = executePurchasedServerPlan(
    fakeNs,
    createPlan([buy(8)]),
    defaultOptions({ reserve: 5_000 })
  );

  if (result.status !== "failed" || !result.errors.some((error) => error.includes("Reserve"))) {
    throw new Error("Expected reserve validation failure.");
  }
}

function runChangedCostValidationTest(): void {
  const fakeNs = createExecutorNs({ money: 100_000, serverCostPerRam: 1_100 });
  const result = executePurchasedServerPlan(fakeNs, createPlan([buy(8)]), defaultOptions());

  if (result.status !== "failed" || !result.errors.some((error) => error.includes("cost changed"))) {
    throw new Error("Expected a changed live purchase cost to invalidate the exact plan.");
  }

  if (fakeNs.cloud.getServerNames().length !== 0) {
    throw new Error("Changed purchase cost must be rejected before mutation.");
  }
}

function defaultOptions(
  overrides: Partial<PurchasedServerExecutionOptions> = {}
): PurchasedServerExecutionOptions {
  return {
    dryRun: false,
    hostnamePrefix: "pserv",
    abortOnFirstFailure: false,
    reserve: 0,
    ...overrides,
  };
}

function buy(targetRam: number): PurchasedServerPlanStep {
  return {
    type: "buy",
    host: null,
    targetRam,
    cost: targetRam * 1_000,
    ramGain: targetRam,
    reason: "test buy",
  };
}

function replace(host: string, targetRam: number): PurchasedServerPlanStep {
  return {
    type: "replace",
    host,
    targetRam,
    cost: (targetRam - 2) * 1_000,
    ramGain: targetRam - 2,
    reason: "test replace",
  };
}

function createPlan(steps: PurchasedServerPlanStep[]): PurchasedServerPlan {
  const totalCost = steps.reduce((total, step) => total + step.cost, 0);
  const netRamGain = steps.reduce((total, step) => total + step.ramGain, 0);

  return {
    budget: 1_000_000,
    spendableBudget: 1_000_000,
    reserve: 0,
    totalCost,
    currentPurchasedRam: 0,
    projectedPurchasedRam: netRamGain,
    netRamGain,
    totalRamGain: netRamGain,
    efficiency: totalCost > 0 ? netRamGain / totalCost : 0,
    remainingBudget: 1_000_000 - totalCost,
    slotsUsedBefore: 0,
    slotsUsedAfter: steps.filter((step) => step.type === "buy").length,
    steps,
    reason: "test plan",
  };
}

interface FakeExecutorOptions {
  money: number;
  servers?: Record<string, number>;
  failPurchases?: Set<string>;
  serverCostPerRam?: number;
}

interface FakeExecutorNs extends NS {
  wasKilled: (server: string) => boolean;
}

function createExecutorNs(options: FakeExecutorOptions): FakeExecutorNs {
  let money = options.money;
  const servers: Record<string, number> = { ...(options.servers ?? {}) };
  const killed = new Set<string>();
  const failPurchases = options.failPurchases ?? new Set<string>();

  return {
    getServerMoneyAvailable: () => money,
    getServerMaxRam: (server: string) => servers[server] ?? 0,
    serverExists: (server: string) => server in servers,
    killall: (server?: string) => {
      if (server) {
        killed.add(server);
      }

      return true;
    },
    wasKilled: (server: string) => killed.has(server),
    cloud: {
      getServerNames: () => Object.keys(servers).sort((a, b) => a.localeCompare(b)),
      getServerLimit: () => 25,
      getRamLimit: () => 16,
      getServerCost: (ram: number) => ram * (options.serverCostPerRam ?? 1_000),
      getServerUpgradeCost: (server: string, ram: number) => {
        const currentRam = servers[server];
        if (!currentRam || ram <= currentRam) {
          return -1;
        }

        return (ram - currentRam) * 1_000;
      },
      upgradeServer: (server: string, ram: number) => {
        const currentRam = servers[server];
        const cost = currentRam && ram > currentRam ? (ram - currentRam) * 1_000 : -1;

        if (cost <= 0 || money < cost) {
          return false;
        }

        money -= cost;
        servers[server] = ram;
        return true;
      },
      purchaseServer: (hostname: string, ram: number) => {
        const cost = ram * (options.serverCostPerRam ?? 1_000);
        if (failPurchases.has(hostname) || money < cost || hostname in servers) {
          return "";
        }

        money -= cost;
        servers[hostname] = ram;
        return hostname;
      },
      deleteServer: (server: string) => {
        if (!(server in servers)) {
          return false;
        }

        delete servers[server];
        return true;
      },
    },
  } as unknown as FakeExecutorNs;
}
