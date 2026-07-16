import type { FactionName, FactionWorkType, NS } from "@ns";
import { getAllServers, getNetworkPath } from "../common/network";

export interface FactionAccessTarget {
  readonly server: string;
  readonly faction: string;
  readonly portfolioIds: readonly string[];
  readonly priorityClass: "required" | "progression" | "optional";
  readonly requiredHackingLevel?: number;
  readonly explanation: string;
}

export type FactionAccessPlanStatus =
  | "completed"
  | "waiting-for-discovery"
  | "waiting-for-root"
  | "waiting-for-hacking-level"
  | "waiting-for-singularity"
  | "install-backdoor"
  | "waiting-for-invitation"
  | "join-faction"
  | "blocked"
  | "invalid"
  | "failed";

export interface FactionAccessPlan {
  readonly id: string;
  readonly status: FactionAccessPlanStatus;
  readonly target: FactionAccessTarget | null;
  readonly path: readonly string[];
  readonly currentHackingLevel: number;
  readonly requiredHackingLevel: number | null;
  readonly rootAvailable: boolean;
  readonly backdoorInstalled: boolean;
  readonly invitationAvailable: boolean;
  readonly factionJoined: boolean;
  readonly singularityAvailable: boolean;
  readonly explanation: string;
}

export interface FactionAccessExecutionResult {
  readonly planId: string;
  readonly status: "completed" | "waiting" | "blocked" | "failed";
  readonly backdoorInstalled: boolean;
  readonly factionJoined: boolean;
  readonly returnedHome: boolean;
  readonly interruptedActivity: string | null;
  readonly warnings: readonly string[];
  readonly explanation: string;
}

export interface FactionProgressionPlan {
  readonly faction: string;
  readonly targetReputation: number;
  readonly currentReputation: number;
  readonly workType: FactionWorkType | null;
  readonly status: "completed" | "work" | "blocked";
  readonly explanation: string;
}

export const DEFAULT_FACTION_ACCESS_TARGETS: readonly FactionAccessTarget[] = Object.freeze([
  target("CSEC", "CyberSec", "required", ["early-hacking-v1"], "CyberSec supplies the initial hacking augmentation portfolio."),
  target("avmnite-02h", "NiteSec", "progression", ["mid-hacking-v1"], "NiteSec supplies the next hacking progression portfolio."),
  target("I.I.I.I", "The Black Hand", "progression", ["mid-hacking-v1"], "The Black Hand supplies later hacking progression."),
  target("run4theh111z", "BitRunners", "progression", ["late-hacking-v1"], "BitRunners supplies late hacking progression."),
]);

export function planFactionAccess(
  ns: NS,
  activePortfolioId: string,
  configuredTargets: readonly FactionAccessTarget[] = DEFAULT_FACTION_ACCESS_TARGETS
): FactionAccessPlan {
  const relevant = configuredTargets
    .filter((entry) => entry.portfolioIds.includes(activePortfolioId))
    .sort(compareTargets);
  const joined = ns.getPlayer().factions.map(String);
  const invitations = safeInvitations(ns);
  const discovered = new Set(getAllServers(ns));
  const singularityAvailable = hasBackdoorCapabilities(ns);
  const hackingLevel = ns.getHackingLevel();

  const selected = relevant.find((entry) => !joined.includes(entry.faction)) ?? null;
  if (!selected) {
    return plan("completed", null, [], hackingLevel, null, false, false, false, true, singularityAvailable, "Every faction relevant to the active portfolio is joined.");
  }
  if (!discovered.has(selected.server)) {
    return plan("waiting-for-discovery", selected, [], hackingLevel, selected.requiredHackingLevel ?? null, false, false, invitations.includes(selected.faction), false, singularityAvailable, `${selected.server} is not discovered.`);
  }

  const server = ns.getServer(selected.server);
  const requiredHackingLevel = selected.requiredHackingLevel
    ?? server.requiredHackingSkill
    ?? ns.getServerRequiredHackingLevel(selected.server);
  const path = getNetworkPath(ns, selected.server) ?? [];
  if (invitations.includes(selected.faction)) {
    return plan("join-faction", selected, path, hackingLevel, requiredHackingLevel, Boolean(server.hasAdminRights), Boolean(server.backdoorInstalled), true, false, singularityAvailable, `A relevant ${selected.faction} invitation is available.`);
  }
  if (!server.hasAdminRights) {
    return plan("waiting-for-root", selected, path, hackingLevel, requiredHackingLevel, false, Boolean(server.backdoorInstalled), false, false, singularityAvailable, `${selected.server} must be rooted first.`);
  }
  if (hackingLevel < requiredHackingLevel) {
    return plan("waiting-for-hacking-level", selected, path, hackingLevel, requiredHackingLevel, true, Boolean(server.backdoorInstalled), false, false, singularityAvailable, `Hacking level ${hackingLevel}/${requiredHackingLevel}.`);
  }
  if (server.backdoorInstalled) {
    return plan("waiting-for-invitation", selected, path, hackingLevel, requiredHackingLevel, true, true, false, false, singularityAvailable, `Backdoor is installed; waiting for ${selected.faction} invitation.`);
  }
  if (!singularityAvailable) {
    return plan("waiting-for-singularity", selected, path, hackingLevel, requiredHackingLevel, true, false, false, false, false, "Singularity connect/installBackdoor is unavailable.");
  }
  return plan("install-backdoor", selected, path, hackingLevel, requiredHackingLevel, true, false, false, false, true, `Install the backdoor required for ${selected.faction}.`);
}

export async function executeFactionAccessPlan(
  ns: NS,
  input: FactionAccessPlan
): Promise<FactionAccessExecutionResult> {
  if (!input.target) return accessResult(input.id, "completed", false, true, true, null, [], input.explanation);
  const warnings: string[] = [];
  let returnedHome = false;
  let interruptedActivity: string | null = null;
  let installed = Boolean(input.backdoorInstalled);
  let joined = input.factionJoined;
  const connectedHosts: string[] = ["home"];

  try {
    if (input.status === "join-faction") {
      joined = ns.singularity.joinFaction(input.target.faction as FactionName);
      return accessResult(input.id, joined ? "completed" : "failed", installed, joined, true, null, warnings, joined ? `Joined ${input.target.faction}.` : `Failed to join ${input.target.faction}.`);
    }
    if (input.status !== "install-backdoor") {
      return accessResult(input.id, input.status === "completed" ? "completed" : "waiting", installed, joined, true, null, warnings, input.explanation);
    }

    const fresh = planFactionAccess(ns, input.target.portfolioIds[0], [input.target]);
    if (fresh.status !== "install-backdoor") {
      return accessResult(input.id, "blocked", fresh.backdoorInstalled, fresh.factionJoined, true, null, warnings, `Pre-execution validation changed to ${fresh.status}.`);
    }

    const currentWork = ns.singularity.getCurrentWork();
    if (currentWork) {
      const description = JSON.stringify(currentWork);
      if (!description.includes(input.target.faction)) {
        return accessResult(input.id, "blocked", false, false, true, null, warnings, "A higher-priority incompatible Singularity activity is active.");
      }
      interruptedActivity = description;
      ns.singularity.stopAction();
    }

    for (const host of fresh.path.slice(1)) {
      if (!ns.singularity.connect(host)) {
        throw new Error(`Failed to connect to ${host}.`);
      }
      connectedHosts.push(host);
    }
    await ns.singularity.installBackdoor();
    installed = Boolean(ns.getServer(input.target.server).backdoorInstalled);
  } catch (error) {
    warnings.push(error instanceof Error ? error.message : String(error));
  } finally {
    try {
      returnedHome = true;
      for (const host of connectedHosts.slice(0, -1).reverse()) {
        if (!ns.singularity.connect(host)) {
          returnedHome = false;
          warnings.push(`Failed to return through ${host}.`);
          break;
        }
      }
    } catch (error) {
      returnedHome = false;
      warnings.push(`Return to home failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  if (installed) {
    const invitations = safeInvitations(ns);
    if (invitations.includes(input.target.faction)) {
      joined = ns.singularity.joinFaction(input.target.faction as FactionName);
    }
  }
  const status = installed && returnedHome ? "completed" : "failed";
  return accessResult(
    input.id,
    status,
    installed,
    joined,
    returnedHome,
    interruptedActivity,
    warnings,
    installed ? `Backdoor installed for ${input.target.faction}; invitation/join state re-observed.` : `Backdoor execution failed for ${input.target.server}.`
  );
}

export function planFactionWork(
  ns: NS,
  faction: string,
  targetReputation: number
): FactionProgressionPlan {
  if (!ns.getPlayer().factions.includes(faction as FactionName)) {
    return Object.freeze({
      faction,
      targetReputation,
      currentReputation: 0,
      workType: null,
      status: "blocked",
      explanation: `${faction} is not joined.`,
    });
  }
  const currentReputation = ns.singularity.getFactionRep(faction as FactionName);
  if (currentReputation >= targetReputation) {
    return Object.freeze({
      faction,
      targetReputation,
      currentReputation,
      workType: null,
      status: "completed",
      explanation: `${faction} reputation target is satisfied.`,
    });
  }
  const types = [...ns.singularity.getFactionWorkTypes(faction as FactionName)]
    .sort((a, b) => String(a).localeCompare(String(b)));
  const workType = types.find((type) => String(type) === "hacking") ?? types[0] ?? null;
  return Object.freeze({
    faction,
    targetReputation,
    currentReputation,
    workType,
    status: workType ? "work" : "blocked",
    explanation: workType
      ? `Work for ${faction} using ${String(workType)} until ${targetReputation}.`
      : `${faction} exposes no supported work type.`,
  });
}

export function executeFactionProgressionPlan(ns: NS, input: FactionProgressionPlan): boolean {
  if (input.status === "completed") {
    const current = ns.singularity.getCurrentWork();
    if (current && JSON.stringify(current).includes(input.faction)) ns.singularity.stopAction();
    return true;
  }
  if (input.status !== "work" || !input.workType) return false;
  return ns.singularity.workForFaction(input.faction as FactionName, input.workType, false);
}

function target(
  server: string,
  faction: string,
  priorityClass: FactionAccessTarget["priorityClass"],
  portfolioIds: readonly string[],
  explanation: string
): FactionAccessTarget {
  return Object.freeze({
    server,
    faction,
    portfolioIds: Object.freeze([...portfolioIds]),
    priorityClass,
    explanation,
  });
}

function compareTargets(a: FactionAccessTarget, b: FactionAccessTarget): number {
  const ranks = { required: 3, progression: 2, optional: 1 };
  return ranks[b.priorityClass] - ranks[a.priorityClass]
    || a.faction.localeCompare(b.faction)
    || a.server.localeCompare(b.server);
}

function safeInvitations(ns: NS): string[] {
  try {
    return ns.singularity.checkFactionInvitations().map(String).sort((a, b) => a.localeCompare(b));
  } catch {
    return [];
  }
}

function hasBackdoorCapabilities(ns: NS): boolean {
  const singularity = (ns as unknown as { singularity?: Record<string, unknown> }).singularity;
  return Boolean(
    singularity &&
    typeof singularity.connect === "function" &&
    typeof singularity.installBackdoor === "function" &&
    typeof singularity.getCurrentWork === "function"
  );
}

function plan(
  status: FactionAccessPlanStatus,
  selected: FactionAccessTarget | null,
  path: readonly string[],
  currentHackingLevel: number,
  requiredHackingLevel: number | null,
  rootAvailable: boolean,
  backdoorInstalled: boolean,
  invitationAvailable: boolean,
  factionJoined: boolean,
  singularityAvailable: boolean,
  explanation: string
): FactionAccessPlan {
  return Object.freeze({
    id: `faction-access:${selected?.faction ?? "complete"}:${status}:${currentHackingLevel}`,
    status,
    target: selected,
    path: Object.freeze([...path]),
    currentHackingLevel,
    requiredHackingLevel,
    rootAvailable,
    backdoorInstalled,
    invitationAvailable,
    factionJoined,
    singularityAvailable,
    explanation,
  });
}

function accessResult(
  planId: string,
  status: FactionAccessExecutionResult["status"],
  backdoorInstalled: boolean,
  factionJoined: boolean,
  returnedHome: boolean,
  interruptedActivity: string | null,
  warnings: readonly string[],
  explanation: string
): FactionAccessExecutionResult {
  return Object.freeze({
    planId,
    status,
    backdoorInstalled,
    factionJoined,
    returnedHome,
    interruptedActivity,
    warnings: Object.freeze([...warnings]),
    explanation,
  });
}
