import type { NS } from "@ns";
import { rootAll } from "../lib/engine";

export async function main(ns: NS): Promise<void> {
  
  rootAll(ns);
}
