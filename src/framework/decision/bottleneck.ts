import type { ExecutionPolicy } from "./execution-policy";

export enum Bottleneck {
  Programs = "programs",
  HackingLevel = "hacking-level",
  Money = "money",
  Reputation = "reputation",
  DaedalusInvite = "daedalus-invite",
  RedPill = "red-pill",
  FinishBitNode = "finish-bitnode",
  None = "none",
}

export interface BottleneckAnalysis {
  bottleneck: Bottleneck;
  reason: string;
  policy: ExecutionPolicy;
}