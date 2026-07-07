export type ExecutionRole = "money" | "xp" | "share" | "utility";

export interface ExecutionRequest {
  role: ExecutionRole;
  script: string;
  threads: number;
  args: (string | number | boolean)[];
  priority: number;
}