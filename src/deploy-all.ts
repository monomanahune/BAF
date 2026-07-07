import type { NS } from "@ns";
import { deployAll, DeployOptions } from "./lib/engine"

export async function main(ns: NS): Promise<void> {
  const script = String(ns.args[0]);
  const killExisting = parseBooleanArg(ns.args[1], true);
  const target = String(ns.args[2]);
  const reservedRamArg = Number(ns.args[3]);

  const options: DeployOptions = {
    homeReservedRam:
      Number.isFinite(reservedRamArg) ? reservedRamArg : 8
  };

  ns.tprint(
    `Deploying ${script} on ${target} (reserve ${options.homeReservedRam}GB on home)`
  );

  await deployAll(ns, script, target, killExisting, options);
}

function parseBooleanArg(value: unknown, defaultValue: boolean): boolean {
  if (value === undefined || value === null) return defaultValue;
  if (typeof value === "boolean") return value;

  const normalized = String(value).toLowerCase();
  return !(normalized === "false" || normalized === "0" || normalized === "no");
}
