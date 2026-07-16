import type { NS } from "@ns";
import {
  DEFAULT_FACTION_ACCESS_TARGETS,
  executeFactionAccessPlan,
  planFactionAccess,
} from "../progression/faction-access";
import { getNetworkPath } from "../common/network";

export async function main(ns: NS): Promise<void> {
  assertMapping("CSEC", "CyberSec");
  assertMapping("avmnite-02h", "NiteSec");
  assertMapping("I.I.I.I", "The Black Hand");
  assertMapping("run4theh111z", "BitRunners");
  assertEqual(planFactionAccess(fakeNs({ discovered: false }), "early-hacking-v1").status, "waiting-for-discovery", "Undiscovered server.");
  assertEqual(planFactionAccess(fakeNs({ rooted: false }), "early-hacking-v1").status, "waiting-for-root", "Unrooted server.");
  assertEqual(planFactionAccess(fakeNs({ hacking: 1, required: 50 }), "early-hacking-v1").status, "waiting-for-hacking-level", "Low hacking.");
  assertEqual(planFactionAccess(fakeNs({ singularity: false }), "early-hacking-v1").status, "waiting-for-singularity", "Missing Singularity.");
  assertEqual(planFactionAccess(fakeNs({ backdoored: true }), "early-hacking-v1").status, "waiting-for-invitation", "Existing backdoor.");
  assertEqual(planFactionAccess(fakeNs({ joined: ["CyberSec"] }), "early-hacking-v1").status, "completed", "Joined relevant faction.");
  assertEqual(planFactionAccess(fakeNs(), "early-hacking-v1").target?.server, "CSEC", "Relevant portfolio target.");
  assertEqual(getNetworkPath(pathNs(), "CSEC")?.join(">"), "home>alpha>CSEC", "Deterministic path.");
  await testReturnHome();
  ns.tprint("[TEST] faction-access: 13/13 PASS.");
}

function assertMapping(server: string, faction: string): void {
  assertEqual(
    DEFAULT_FACTION_ACCESS_TARGETS.find((target) => target.server === server)?.faction,
    faction,
    `Expected ${server} mapping.`
  );
}

async function testReturnHome(): Promise<void> {
  const connections: string[] = [];
  let backdoored = false;
  const ns = {
    getPlayer: () => ({ factions: [] }),
    scan: (host: string) => host === "home" ? ["alpha"] : host === "alpha" ? ["home", "CSEC"] : ["alpha"],
    getHackingLevel: () => 100,
    getServer: () => ({
      requiredHackingSkill: 1,
      hasAdminRights: true,
      backdoorInstalled: backdoored,
    }),
    getServerRequiredHackingLevel: () => 1,
    singularity: {
      checkFactionInvitations: () => backdoored ? ["CyberSec"] : [],
      getCurrentWork: () => null,
      connect: (host: string) => {
        connections.push(host);
        return true;
      },
      installBackdoor: async () => {
        backdoored = true;
      },
      joinFaction: () => true,
      stopAction: () => true,
    },
  } as unknown as NS;
  const plan = planFactionAccess(ns, "early-hacking-v1");
  const result = await executeFactionAccessPlan(ns, plan);
  assertEqual(result.returnedHome, true, "Executor must return home.");
  assertEqual(connections.join(">"), "alpha>CSEC>alpha>home", "Expected reverse deterministic return path.");
}

function fakeNs(options: {
  discovered?: boolean;
  rooted?: boolean;
  hacking?: number;
  required?: number;
  singularity?: boolean;
  backdoored?: boolean;
  joined?: string[];
} = {}): NS {
  const discovered = options.discovered ?? true;
  const singularityEnabled = options.singularity ?? true;
  return {
    getPlayer: () => ({ factions: options.joined ?? [] }),
    scan: (host: string) => {
      if (!discovered) return [];
      return host === "home" ? ["CSEC"] : ["home"];
    },
    getHackingLevel: () => options.hacking ?? 100,
    getServer: () => ({
      requiredHackingSkill: options.required ?? 1,
      hasAdminRights: options.rooted ?? true,
      backdoorInstalled: options.backdoored ?? false,
    }),
    getServerRequiredHackingLevel: () => options.required ?? 1,
    singularity: singularityEnabled
      ? {
          checkFactionInvitations: () => [],
          connect: () => true,
          installBackdoor: async () => undefined,
          getCurrentWork: () => null,
        }
      : {},
  } as unknown as NS;
}

function pathNs(): NS {
  return {
    scan: (host: string) => {
      if (host === "home") return ["zeta", "alpha"];
      if (host === "alpha") return ["CSEC", "home"];
      if (host === "zeta") return ["home", "CSEC"];
      return ["zeta", "alpha"];
    },
  } as unknown as NS;
}

function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) throw new Error(`${message} Expected ${String(expected)}, got ${String(actual)}.`);
}
