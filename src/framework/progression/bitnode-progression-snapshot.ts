export interface BitNodeProgressionSnapshot {
  readonly bitNode?: number;
  readonly runState?: string;
  readonly hackingLevel?: number;
  readonly joinedFactions?: readonly string[];
  readonly availableFactionInvitations?: readonly string[];
  readonly factionReputation?: Readonly<Record<string, number>>;
  readonly ownedAugmentations?: readonly string[];
  readonly queuedAugmentations?: readonly string[];
  readonly resetReady?: boolean;
  readonly worldDaemonReachable?: boolean;
  readonly worldDaemonRequiredHackingLevel?: number;
  readonly worldDaemonRooted?: boolean;
  readonly worldDaemonBackdoored?: boolean;
  readonly worldDaemonDestroyed?: boolean;
  readonly blockers?: readonly string[];
  readonly unknownFacts?: readonly string[];
  readonly observedAt?: number;
}

export function freezeBitNodeProgressionSnapshot(
  snapshot: BitNodeProgressionSnapshot
): Readonly<BitNodeProgressionSnapshot> {
  return Object.freeze({
    ...snapshot,
    joinedFactions: freezeArray(snapshot.joinedFactions),
    availableFactionInvitations: freezeArray(snapshot.availableFactionInvitations),
    factionReputation: snapshot.factionReputation
      ? Object.freeze({ ...snapshot.factionReputation })
      : undefined,
    ownedAugmentations: freezeArray(snapshot.ownedAugmentations),
    queuedAugmentations: freezeArray(snapshot.queuedAugmentations),
    blockers: freezeArray(snapshot.blockers),
    unknownFacts: freezeArray(snapshot.unknownFacts),
  });
}

function freezeArray<T>(values: readonly T[] | undefined): readonly T[] | undefined {
  return values ? Object.freeze([...values]) : undefined;
}
