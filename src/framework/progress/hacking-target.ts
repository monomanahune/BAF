import type { NS } from "@ns";

const WORLD_DAEMON = "w0r1d_d43m0n";
const BASE_WORLD_DAEMON_HACKING_LEVEL = 3000;
const FALLBACK_WORLD_DAEMON_HACKING_LEVEL = 9000;

export type HackingLevelTargetSource = "explicit" | "world-daemon" | "bitnode-multiplier" | "fallback";

export interface HackingLevelTarget {
  readonly value: number;
  readonly source: HackingLevelTargetSource;
  readonly explanation: string;
}

export function resolveHackingLevelTarget(
  ns: NS,
  explicitTarget: string | number | boolean | undefined
): HackingLevelTarget {
  const parsed = parseNonNegativeNumber(explicitTarget);

  if (parsed !== null) {
    return Object.freeze({
      value: parsed,
      source: "explicit",
      explanation: "Using explicit hacking level target from script arguments.",
    });
  }

  try {
    const requiredLevel = ns.getServerRequiredHackingLevel(WORLD_DAEMON);

    if (Number.isFinite(requiredLevel) && requiredLevel > 0) {
      return Object.freeze({
        value: requiredLevel,
        source: "world-daemon",
        explanation: `Using observed ${WORLD_DAEMON} hacking requirement.`,
      });
    }
  } catch {
    // Fall back below when WorldDaemon is unavailable to this script or API.
  }

  try {
    const difficulty = ns.getBitNodeMultipliers().WorldDaemonDifficulty;

    if (Number.isFinite(difficulty) && difficulty > 0) {
      const estimatedLevel = Math.ceil(BASE_WORLD_DAEMON_HACKING_LEVEL * difficulty);

      return Object.freeze({
        value: estimatedLevel,
        source: "bitnode-multiplier",
        explanation: `Using ${BASE_WORLD_DAEMON_HACKING_LEVEL} base WorldDaemon level x BitNode difficulty ${difficulty}.`,
      });
    }
  } catch {
    // Fall back below when BitNode multipliers are unavailable.
  }

  return Object.freeze({
    value: FALLBACK_WORLD_DAEMON_HACKING_LEVEL,
    source: "fallback",
    explanation: `Using fallback WorldDaemon hacking requirement ${FALLBACK_WORLD_DAEMON_HACKING_LEVEL}.`,
  });
}

function parseNonNegativeNumber(value: string | number | boolean | undefined): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);

    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }

  return null;
}
