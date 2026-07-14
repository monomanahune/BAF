import type {
  EarlyGameCapabilityObservation,
  EarlyGameProfileCandidate,
  EarlyGameRuntimeProfile,
  EarlyGameRuntimeProfileResolution,
} from "./early-game-runtime-model";

export class EarlyGameRuntimeProfileResolver {
  resolve(
    observation: EarlyGameCapabilityObservation,
    profiles: readonly EarlyGameRuntimeProfile[]
  ): EarlyGameRuntimeProfileResolution {
    try {
      const validationErrors = validateProfiles(profiles);
      if (validationErrors.length > 0) {
        return result({
          status: "invalid",
          selectedProfile: null,
          candidates: [],
          errors: validationErrors,
          explanation: `Early-game profile configuration is invalid: ${validationErrors[0]}`,
        });
      }

      const candidates = profiles
        .map((profile) => evaluateProfile(observation, profile))
        .sort((a, b) => a.profile.order - b.profile.order || a.profile.id.localeCompare(b.profile.id));
      const satisfied = candidates.filter((candidate) => candidate.satisfied);

      if (satisfied.length === 0) {
        return result({
          status: "blocked",
          selectedProfile: null,
          candidates,
          errors: [],
          explanation: "No early-game runtime profile is currently satisfied.",
        });
      }

      const highestOrder = Math.max(...satisfied.map((candidate) => candidate.profile.order));
      const highest = satisfied.filter((candidate) => candidate.profile.order === highestOrder);

      if (highest.length > 1) {
        return result({
          status: "ambiguous",
          selectedProfile: null,
          candidates,
          errors: [],
          explanation: `Multiple early-game profiles share satisfied order ${highestOrder}: ${highest.map((candidate) => candidate.profile.id).join(", ")}.`,
        });
      }

      const selected = highest[0].profile;
      return result({
        status: selected.id === "normal-runtime" ? "normal-runtime" : "selected",
        selectedProfile: selected,
        candidates,
        errors: [],
        explanation: `Selected early-game profile ${selected.id}: ${selected.explanation}`,
      });
    } catch (error) {
      return result({
        status: "failed",
        selectedProfile: null,
        candidates: [],
        errors: [error instanceof Error ? error.message : String(error)],
        explanation: "Early-game profile resolution failed unexpectedly.",
      });
    }
  }
}

function evaluateProfile(
  observation: EarlyGameCapabilityObservation,
  profile: EarlyGameRuntimeProfile
): EarlyGameProfileCandidate {
  const blockers: string[] = [];

  if (observation.homeMaxRam < profile.minimumHomeRam) {
    blockers.push(`Home RAM ${observation.homeMaxRam}GB is below required ${profile.minimumHomeRam}GB.`);
  }

  if (observation.externalRootedRam < profile.minimumExternalRam) {
    blockers.push(`External rooted RAM ${observation.externalRootedRam}GB is below required ${profile.minimumExternalRam}GB.`);
  }

  if (profile.workerScript) {
    const worker = observation.scriptRam.find((entry) => entry.script === profile.workerScript);
    if (!worker?.available) blockers.push(`Worker ${profile.workerScript} is not available on home.`);
  }

  if (profile.id === "normal-runtime" && !observation.normalRuntimeAvailable) {
    blockers.push("Normal runtime scripts are not fully available.");
  }

  const missingCapabilities = profile.requiredCapabilities.filter((capability) =>
    !capabilitySatisfied(observation, capability)
  );

  for (const capability of missingCapabilities) {
    blockers.push(`Required capability is missing: ${capability}.`);
  }

  return Object.freeze({
    profile,
    satisfied: blockers.length === 0,
    missingCapabilities: Object.freeze(missingCapabilities),
    blockers: Object.freeze(blockers),
  });
}

function capabilitySatisfied(
  observation: EarlyGameCapabilityObservation,
  capability: string
): boolean {
  if (capability === "rooted-host") return observation.rootedServers.length > 0;
  if (capability === "external-rooted-host") return observation.rootedServers.some((host) => host !== "home");
  if (capability === "hackable-target") return observation.hackableServers.length > 0;
  if (capability === "normal-runtime") return observation.normalRuntimeAvailable;
  return false;
}

function validateProfiles(profiles: readonly EarlyGameRuntimeProfile[]): string[] {
  const errors: string[] = [];
  const ids = new Set<string>();

  if (profiles.length === 0) errors.push("At least one early-game profile is required.");

  for (const profile of profiles) {
    if (ids.has(profile.id)) errors.push(`Duplicate profile id ${profile.id}.`);
    ids.add(profile.id);
    if (!Number.isFinite(profile.order)) errors.push(`Profile ${profile.id} has invalid order.`);
    if (profile.minimumHomeRam < 0) errors.push(`Profile ${profile.id} has negative minimum Home RAM.`);
    if (profile.minimumExternalRam < 0) errors.push(`Profile ${profile.id} has negative minimum external RAM.`);
    if (profile.homeReserve < 0) errors.push(`Profile ${profile.id} has negative Home reserve.`);
    if (profile.minimumTargetImprovementRatio < 0) errors.push(`Profile ${profile.id} has negative target improvement ratio.`);
    if (profile.workerKind && !profile.workerScript) errors.push(`Profile ${profile.id} has worker kind but no worker script.`);
  }

  return errors.sort((a, b) => a.localeCompare(b));
}

function result(
  input: Omit<EarlyGameRuntimeProfileResolution, "warnings">
): EarlyGameRuntimeProfileResolution {
  return Object.freeze({
    ...input,
    candidates: Object.freeze([...input.candidates]),
    warnings: Object.freeze([]),
    errors: Object.freeze([...input.errors]),
  });
}
