import { NS } from "@ns";

export async function main(ns: NS): Promise<void> {
  
    const target: string = (ns.args[0]).toString() || "the-hub";

    while (true) {
        await ns.weaken(target);
    }

}