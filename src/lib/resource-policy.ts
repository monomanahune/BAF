export interface ResourcePolicy {
  moneyRatio: number;
  xpRatio: number;
  shareRatio: number;
  homeReservedRam: number;
}

export function getResourcePolicy(): ResourcePolicy {
  return {
    moneyRatio: 0.50,
    xpRatio: 0.35,
    shareRatio: 0.15,
    homeReservedRam: 32,
  };
}