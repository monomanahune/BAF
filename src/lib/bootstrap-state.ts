import type { NS } from "@ns";
import { GameState } from "./game-state";
import type { TargetGoal } from "../framework/common/targeting";

export type BootstrapState =
  | "EARLY_BOOTSTRAP"
  | "NEED_TOR"
  | "NEED_PORT_OPENERS"
  | "XP_RUSH"
  | "FACTION_BACKDOORS"
  | "MONEY_FARM"
  | "AUGMENTATION_PREP";

export interface BootstrapDecision {
  state: BootstrapState;
  targetGoal: TargetGoal;
  homeReservedRam: number;
  message: string;
}

export function decideBootstrapState(ns: NS, state: GameState): BootstrapDecision {
  if (!state.hasTor) {
    return {
      state: "NEED_TOR",
      targetGoal: "money",
      homeReservedRam: 4,
      message: "Farm money until TOR can be bought.",
    };
  }

  if (!state.programs.bruteSsh || !state.programs.ftpCrack) {
    return {
      state: "NEED_PORT_OPENERS",
      targetGoal: "money",
      homeReservedRam: 4,
      message: "Farm money for early port openers.",
    };
  }

  if (state.hackingLevel < 347) {
    return {
      state: "XP_RUSH",
      targetGoal: "xp",
      homeReservedRam: 4,
      message: "Rush hacking XP until I.I.I.I can be backdoored.",
    };
  }

  if (
    state.canBackdoorCsec ||
    state.canBackdoorNiteSec ||
    state.canBackdoorBlackHand ||
    state.canBackdoorBitRunners
  ) {
    return {
      state: "FACTION_BACKDOORS",
      targetGoal: "balanced",
      homeReservedRam: 8,
      message: "A faction server can be backdoored manually.",
    };
  }

  if (
    state.factions.includes("CyberSec") ||
    state.factions.includes("NiteSec") ||
    state.factions.includes("The Black Hand")
  ) {
    return {
      state: "AUGMENTATION_PREP",
      targetGoal: "money",
      homeReservedRam: 8,
      message: "Farm money while working faction reputation.",
    };
  }

  return {
    state: "MONEY_FARM",
    targetGoal: "money",
    homeReservedRam: 8,
    message: "General money farming.",
  };
}
