import type { NS } from "@ns";

export interface GameState {
  hackingLevel: number;
  money: number;
  hasTor: boolean;
  programs: {
    bruteSsh: boolean;
    ftpCrack: boolean;
    relaySmtp: boolean;
    httpWorm: boolean;
    sqlInject: boolean;
  };
  factions: string[];
  canBackdoorCsec: boolean;
  canBackdoorNiteSec: boolean;
  canBackdoorBlackHand: boolean;
  canBackdoorBitRunners: boolean;
}

export function getGameState(ns: NS): GameState {
  const player = ns.getPlayer();

  return {
    hackingLevel: ns.getHackingLevel(),
    money: ns.getServerMoneyAvailable("home"),
    hasTor: ns.hasTorRouter(),

    programs: {
      bruteSsh: ns.fileExists("BruteSSH.exe", "home"),
      ftpCrack: ns.fileExists("FTPCrack.exe", "home"),
      relaySmtp: ns.fileExists("relaySMTP.exe", "home"),
      httpWorm: ns.fileExists("HTTPWorm.exe", "home"),
      sqlInject: ns.fileExists("SQLInject.exe", "home"),
    },

    factions: player.factions,

    canBackdoorCsec: canBackdoor(ns, "CSEC"),
    canBackdoorNiteSec: canBackdoor(ns, "avmnite-02h"),
    canBackdoorBlackHand: canBackdoor(ns, "I.I.I.I"),
    canBackdoorBitRunners: canBackdoor(ns, "run4theh111z"),
  };
}

function canBackdoor(ns: NS, server: string): boolean {
  return (
    ns.serverExists(server) &&
    ns.hasRootAccess(server) &&
    ns.getHackingLevel() >= ns.getServerRequiredHackingLevel(server) &&
    !ns.getServer(server).backdoorInstalled
  );
}