import type { NS } from "@ns";
import { getRootedServers } from "../common/network";
import {
  nextPurchasedServerRam,
  type AccessRuntimeCapacityObservation,
} from "./access-runtime-capacity";

export class AccessRuntimeCapacityRepository {
  public constructor(private readonly ns: NS) {}

  public observe(script: string, homeReservedRam: number, observedAt = Date.now()): AccessRuntimeCapacityObservation {
    const errors: string[] = [];
    let scriptExists = false;
    let requiredRam = 0;
    let money = 0;
    let hosts: AccessRuntimeCapacityObservation["hosts"] = [];
    let runningHost: string | null = null;
    let purchasedServers: string[] = [];
    let purchasedServerRam = 0;
    let serverLimit = 0;
    let maximumPurchasedServerRam = 0;
    let targetRam = 0;
    let targetCost = Number.NaN;

    try {
      scriptExists = this.ns.fileExists(script, "home");
      requiredRam = scriptExists ? this.ns.getScriptRam(script, "home") : 0;
      if (!scriptExists || requiredRam <= 0) errors.push(`${script} is missing or has unknown RAM cost.`);
    } catch (error) {
      errors.push(`Script observation failed: ${message(error)}`);
    }

    try {
      money = this.ns.getServerMoneyAvailable("home");
    } catch (error) {
      errors.push(`Money observation failed: ${message(error)}`);
    }

    try {
      hosts = Object.freeze(getRootedServers(this.ns)
        .map((hostname) => {
          const maxRam = this.ns.getServerMaxRam(hostname);
          return Object.freeze({
            hostname,
            maxRam,
            freeRam: Math.max(0, maxRam - this.ns.getServerUsedRam(hostname) - (hostname === "home" ? homeReservedRam : 0)),
          });
        })
        .sort((a, b) => a.hostname.localeCompare(b.hostname)));
      runningHost = hosts
        .map((host) => host.hostname)
        .find((hostname) => this.ns.ps(hostname).some((process) => process.filename === script)) ?? null;
    } catch (error) {
      errors.push(`Rooted capacity observation failed: ${message(error)}`);
    }

    try {
      purchasedServers = this.ns.cloud.getServerNames().sort((a, b) => a.localeCompare(b));
      purchasedServerRam = purchasedServers.reduce((total, hostname) => total + this.ns.getServerMaxRam(hostname), 0);
      serverLimit = this.ns.cloud.getServerLimit();
      maximumPurchasedServerRam = this.ns.cloud.getRamLimit();
      targetRam = nextPurchasedServerRam(requiredRam);
      targetCost = this.ns.cloud.getServerCost(targetRam);
    } catch (error) {
      errors.push(`Purchased-server observation failed: ${message(error)}`);
    }

    return Object.freeze({
      status: errors.length === 0 ? "complete" : errors.length < 3 ? "partial" : "failed",
      observedAt,
      script,
      scriptExists,
      requiredRam,
      targetRam,
      targetCost,
      money,
      hosts,
      runningHost,
      purchasedServers: Object.freeze([...purchasedServers]),
      purchasedServerRam,
      serverLimit,
      maximumPurchasedServerRam,
      errors: Object.freeze(errors),
    });
  }
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
