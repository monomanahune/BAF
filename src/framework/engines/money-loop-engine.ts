import type { NS } from "@ns";
import type { ExecutionRequest } from "../core/execution-request";
import { executeRequest } from "../core/execution-engine";

export async function runMoneyLoopEngine(
  ns: NS,
  target: string,
  ramBudget: number,
  homeReservedRam: number
): Promise<boolean> {
  const script = "loop.js";
  const scriptRam = ns.getScriptRam(script, "home");

  if (scriptRam <= 0) return false;

  const threads = Math.floor(ramBudget / scriptRam);
  if (threads <= 0) return false;

  const request: ExecutionRequest = {
    role: "money",
    script,
    threads,
    args: [target],
    priority: 80,
  };

  const result = await executeRequest(ns, request, { homeReservedRam });

  return result.launchedThreads > 0;
}