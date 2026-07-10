import type { NS } from "@ns";
import { findPath } from "../framework/common/network";


export async function main(ns: NS): Promise<void> {
  const target = String(ns.args[0] ?? "CSEC");

  findPath(ns, target);
}
