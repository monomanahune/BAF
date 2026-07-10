import type { NS } from "@ns";
import { runRootEngine } from "../engines/root-engine";

export interface InfrastructureReport {
  rootedServers: number;
}

export function runInfrastructureManager(ns: NS): InfrastructureReport {
  return {
    rootedServers: runRootEngine(ns),
  };
}
