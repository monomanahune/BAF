export enum RunPhase {
  Early = "early",
  ProgramAcquisition = "program-acquisition",
  DaedalusRush = "daedalus-rush",
  BitNodeRush = "bitnode-rush",
  FactionProgression = "faction-progression",
  AugmentationRush = "augmentation-rush",
  Idle = "idle",
}

export interface RunState {
  phase: RunPhase;
  reason: string;
}