import { createDefaultStrategicRuntimeHistoryPolicy } from "./strategic-runtime-history-model";
import { InMemoryStrategicRuntimeHistoryStore } from "./strategic-runtime-history-store";

const strategicRuntimeHistoryStore = new InMemoryStrategicRuntimeHistoryStore(
  createDefaultStrategicRuntimeHistoryPolicy()
);

export function getStrategicRuntimeHistoryStore(): InMemoryStrategicRuntimeHistoryStore {
  return strategicRuntimeHistoryStore;
}
