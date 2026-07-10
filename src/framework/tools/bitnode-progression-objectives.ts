import type { NS } from "@ns";
import { getAllServers } from "../common/network";
import { BitNodeProgressionObjectiveAdvisor } from "../progression/bitnode-progression-objective-advisor";
import type { BitNodeProgressionSnapshot } from "../progression/bitnode-progression-snapshot";
import { freezeBitNodeProgressionSnapshot } from "../progression/bitnode-progression-snapshot";
import type { StrategicGoal } from "../strategy/strategic-decision";
import { LexicographicStrategicObjectiveResolver } from "../strategy/strategic-objective-resolver";

const WORLD_DAEMON = "w0r1d_d43m0n";

export async function main(ns: NS): Promise<void> {
  const goal = String(ns.args[0] ?? "complete-bitnode") as StrategicGoal;
  const snapshot = createSnapshot(ns, String(ns.args[1] ?? ""));
  const advisor = new BitNodeProgressionObjectiveAdvisor();
  const candidates = advisor.getCandidates(goal, snapshot);
  const resolution = new LexicographicStrategicObjectiveResolver().resolve(
    goal,
    {
      availableMoney: ns.getServerMoneyAvailable("home"),
      financialReserve: 0,
      horizonSeconds: 0,
      tacticalPhase: snapshot.runState,
      strategicGoal: goal,
    },
    candidates
  );

  ns.tprint(`[PROGRESSION] goal=${goal}`);
  ns.tprint(
    `[PROGRESSION] bitNode=${formatUnknown(snapshot.bitNode)} runState=${formatUnknown(snapshot.runState)} hacking=${formatUnknown(snapshot.hackingLevel)}`
  );
  ns.tprint(
    `[PROGRESSION] worldDaemon reachable=${formatUnknown(snapshot.worldDaemonReachable)} requiredHack=${formatUnknown(snapshot.worldDaemonRequiredHackingLevel)} rooted=${formatUnknown(snapshot.worldDaemonRooted)} backdoored=${formatUnknown(snapshot.worldDaemonBackdoored)}`
  );

  for (const candidate of candidates) {
    ns.tprint(
      `[PROGRESSION][CANDIDATE] ${candidate.id} | objective=${candidate.objective} status=${candidate.status} necessity=${candidate.necessity}`
    );
    ns.tprint(
      `  prerequisites=${candidate.prerequisiteIds.join(", ") || "none"} blockers=${candidate.blockingConditions.join("; ") || "none"}`
    );
    ns.tprint(`  evidence=${candidate.evidence.join("; ") || "none"}`);
    ns.tprint(`  ${candidate.explanation}`);
  }

  ns.tprint(
    `[PROGRESSION][RESOLUTION] status=${resolution.status} selected=${resolution.selectedCandidate?.id ?? "none"}`
  );
  ns.tprint(`[PROGRESSION][RESOLUTION] ${resolution.diagnostic}`);
}

function createSnapshot(ns: NS, explicitRunState: string): Readonly<BitNodeProgressionSnapshot> {
  const servers = getAllServers(ns);
  const worldDaemonReachable = servers.includes(WORLD_DAEMON);
  const worldDaemonServer = worldDaemonReachable ? ns.getServer(WORLD_DAEMON) : undefined;
  const singularity = (ns as unknown as { singularity?: Partial<NS["singularity"]> }).singularity;
  const resetInfo = getResetInfo(ns);

  return freezeBitNodeProgressionSnapshot({
    bitNode: resetInfo?.currentNode,
    runState: explicitRunState || undefined,
    hackingLevel: ns.getHackingLevel(),
    joinedFactions: ns.getPlayer().factions,
    availableFactionInvitations: typeof singularity?.checkFactionInvitations === "function"
      ? singularity.checkFactionInvitations()
      : undefined,
    ownedAugmentations: typeof singularity?.getOwnedAugmentations === "function"
      ? singularity.getOwnedAugmentations(false)
      : undefined,
    queuedAugmentations: typeof singularity?.getOwnedAugmentations === "function"
      ? singularity.getOwnedAugmentations(true).filter((augmentation) =>
        !singularity.getOwnedAugmentations?.(false).includes(augmentation)
      )
      : undefined,
    worldDaemonReachable,
    worldDaemonRequiredHackingLevel: worldDaemonReachable
      ? getServerRequiredHackingLevel(ns, WORLD_DAEMON)
      : undefined,
    worldDaemonRooted: worldDaemonServer?.hasAdminRights,
    worldDaemonBackdoored: worldDaemonServer?.backdoorInstalled,
    worldDaemonDestroyed: undefined,
    unknownFacts: [
      "worldDaemonDestroyed is not observable from this diagnostic tool.",
      ...(worldDaemonReachable ? [] : ["WorldDaemon is not currently visible in the network scan."]),
      ...(typeof singularity?.checkFactionInvitations === "function" ? [] : ["faction invitations require Singularity access."]),
      ...(typeof singularity?.getOwnedAugmentations === "function" ? [] : ["owned augmentations require Singularity access."]),
    ],
    observedAt: Date.now(),
  });
}

function getServerRequiredHackingLevel(ns: NS, host: string): number | undefined {
  try {
    return ns.getServerRequiredHackingLevel(host);
  } catch {
    return undefined;
  }
}

function getResetInfo(ns: NS): { currentNode?: number } | undefined {
  try {
    return ns.getResetInfo();
  } catch {
    return undefined;
  }
}

function formatUnknown(value: string | number | boolean | undefined): string {
  return value === undefined ? "unknown" : String(value);
}
