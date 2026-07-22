import type { NS } from "@ns";
import { BootstrapActionExecutor } from "./bootstrap-action-executor.js";
import { createBootstrapConfiguration } from "./bootstrap-config.js";
import { BootstrapObserver } from "./bootstrap-observer.js";
import { BootstrapRuntime } from "./bootstrap-runtime.js";
import { createDefaultBootstrapStages } from "./bootstrap-stage.js";

export async function main(ns: NS): Promise<void> {
  const homeReserve = parseNonNegativeNumber(ns.args[0]) ?? 0;
  const loopDelayMs = parsePositiveNumber(ns.args[1]) ?? 10_000;
  const autopilotScript = parseString(ns.args[2]) ?? "autopilot-v2.js";
  const workerTarget = parseString(ns.args[3]) ?? "n00dles";
  const configuration = createBootstrapConfiguration({
    homeReserve,
    loopDelayMs,
    autopilotScript,
    lightweightWorkerTarget: workerTarget,
    lightweightWorkerArgs: Object.freeze([workerTarget, "--baf-bootstrap-managed"]),
  });
  const observer = new BootstrapObserver(ns, configuration);
  const runtime = new BootstrapRuntime(
    observer,
    createDefaultBootstrapStages(),
    configuration,
    new BootstrapActionExecutor(ns, configuration)
  );

  while (true) {
    const result = await runtime.runCycle(true);
    ns.tprint(`[BOOTSTRAP] cycle=${result.id} status=${result.status} stage=${result.stageResolution.selectedStage?.id ?? result.stageResolution.status}`);
    ns.tprint(`[BOOTSTRAP] ${result.explanation}`);
    for (const error of result.errors) {
      ns.tprint(`[BOOTSTRAP][ERROR] ${error.code}${error.subject ? ` subject=${error.subject}` : ""} | ${error.message}`);
    }
    if (result.status === "handoff-completed") {
      ns.tprint("[BOOTSTRAP] Full Autopilot owns runtime coordination; Bootstrap is terminating.");
      return;
    }
    await ns.sleep(configuration.loopDelayMs);
  }
}

function parseString(value: string | number | boolean | undefined): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function parseNonNegativeNumber(value: string | number | boolean | undefined): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

function parsePositiveNumber(value: string | number | boolean | undefined): number | null {
  const parsed = parseNonNegativeNumber(value);
  return parsed !== null && parsed > 0 ? parsed : null;
}
