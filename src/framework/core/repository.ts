import type { NS } from "@ns";

export abstract class Repository {
  protected lastRefresh = 0;

  constructor(protected readonly ns: NS) {}

  protected abstract refresh(): void;

  protected ensureFresh(maxAgeMs = 5_000): void {
    const now = Date.now();

    if (now - this.lastRefresh > maxAgeMs) {
      this.refresh();
      this.lastRefresh = now;
    }
  }

  public invalidate(): void {
    this.lastRefresh = 0;
  }
}