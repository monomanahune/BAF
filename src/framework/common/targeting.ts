import type { NS } from "@ns";
import { getRootedServers } from "./network";

export type TargetGoal = "money" | "xp" | "balanced";

export interface TargetScore {
  server: string;
  score: number;
  moneyScore: number;
  xpScore: number;
  balancedScore: number;
}

export function findBestTarget(
  ns: NS,
  goal: TargetGoal = "money"
): string | null {
  const scored = getTargetScores(ns);

  if (scored.length === 0) {
    return null;
  }

  const sorted = [...scored].sort((a, b) => {
    if (goal === "xp") return b.xpScore - a.xpScore;
    if (goal === "balanced") return b.balancedScore - a.balancedScore;
    return b.moneyScore - a.moneyScore;
  });

  return sorted[0]?.server ?? null;
}

export function getTargetScores(ns: NS): TargetScore[] {
  const rootedServers = getRootedServers(ns);

  return rootedServers
    .filter((server) => isValidTarget(ns, server))
    .map((server) => {
      const moneyScore = scoreMoneyTarget(ns, server);
      const xpScore = scoreXpTarget(ns, server);
      const balancedScore = moneyScore * 0.7 + xpScore * 0.3;

      return {
        server,
        score: balancedScore,
        moneyScore,
        xpScore,
        balancedScore,
      };
    });
}

function isValidTarget(ns: NS, server: string): boolean {
  return (
    server !== "home" &&
    ns.hasRootAccess(server) &&
    ns.getServerMaxMoney(server) > 0 &&
    ns.getServerRequiredHackingLevel(server) <= ns.getHackingLevel() &&
    ns.hackAnalyzeChance(server) >= 0.50
  );
}

function scoreMoneyTarget(ns: NS, server: string): number {
  const maxMoney = ns.getServerMaxMoney(server);
  const minSecurity = ns.getServerMinSecurityLevel(server);
  const requiredHack = ns.getServerRequiredHackingLevel(server);
  const playerHack = ns.getHackingLevel();

  const hackChance = ns.hackAnalyzeChance(server);
  const hackPercent = ns.hackAnalyze(server);

  const hackTime = ns.getHackTime(server) / 1000;
  const growTime = ns.getGrowTime(server) / 1000;
  const weakenTime = ns.getWeakenTime(server) / 1000;

  const levelRatio = requiredHack / Math.max(playerHack, 1);

  if (levelRatio > 1) return 0;

  // Pénalité forte si la cible est encore trop dure.
  const chancePenalty =
    hackChance >= 0.99 ? 1 :
    hackChance >= 0.90 ? 1.2 :
    hackChance >= 0.80 ? 1.8 :
    hackChance >= 0.70 ? 3 :
    hackChance >= 0.60 ? 6 :
    20;

  // Pour un moteur batché, weakenTime compte, mais moins qu'avant.
  const timePenalty = Math.pow(Math.max(weakenTime, 1), 0.45);

  // Les grosses cibles doivent être favorisées.
  const moneyPotential = Math.pow(maxMoney, 1.25);

  // Approximation du rendement par thread.
  const hackEfficiency = Math.max(hackPercent, 0.000001) * Math.max(hackChance, 0.01);

  // Une cible très basse par rapport à ton niveau peut rester bonne,
  // mais on évite de sur-récompenser les mini-serveurs.
  const levelPenalty =
    levelRatio > 0.9 ? 2 :
    levelRatio > 0.75 ? 1.5 :
    levelRatio < 0.15 ? 1.3 :
    1;

  return (
    moneyPotential *
    hackEfficiency /
    Math.max(minSecurity, 1) /
    timePenalty /
    chancePenalty /
    levelPenalty
  );
}

function scoreXpTarget(ns: NS, server: string): number {
  const weakenTime = ns.getWeakenTime(server) / 1000;
  const requiredHack = ns.getServerRequiredHackingLevel(server);
  const playerHack = ns.getHackingLevel();
  const minSecurity = ns.getServerMinSecurityLevel(server);

  const levelRatio = requiredHack / Math.max(playerHack, 1);

  return (
    Math.max(levelRatio, 0.05) *
    Math.max(minSecurity, 1) /
    Math.max(weakenTime, 1)
  );
}