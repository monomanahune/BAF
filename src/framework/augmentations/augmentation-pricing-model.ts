export const NEUROFLUX_GOVERNOR = "NeuroFlux Governor";

export const SHADOWS_OF_ANARCHY_AUGMENTATIONS = Object.freeze([
  "SoA - Beauty of Aphrodite",
  "SoA - Chaos of Dionysus",
  "SoA - Flood of Poseidon",
  "SoA - Hunt of Artemis",
  "SoA - Knowledge of Apollo",
  "SoA - Might of Ares",
  "SoA - Trickery of Hermes",
  "SoA - phyzical WKS harmonizer",
  "SoA - Wisdom of Athena",
] as const);

export interface AugmentationPricingConfiguration {
  /**
   * Bitburner's MultipleAugMultiplier adjusted for the active Source-File 11
   * level. The observed price already contains escalation from queued purchases,
   * so this applies to projected purchases only.
   */
  readonly standardPurchaseMultiplier: number;
  readonly neuroFluxLevelMultiplier: number;
  readonly shadowsOfAnarchyPurchaseMultiplier: number;
  readonly shadowsOfAnarchyReputationMultiplier: number;
}

export interface AugmentationPricingState {
  readonly priorStandardPurchases: number;
  readonly priorShadowsOfAnarchyPurchases: number;
  readonly priorPurchasesByAugmentation: Readonly<Record<string, number>>;
}

export interface AugmentationPriceProjectionInput {
  readonly augmentationName: string;
  readonly observedPrice: number;
  readonly observedReputationRequirement: number;
  readonly state: AugmentationPricingState;
  readonly configuration: AugmentationPricingConfiguration;
}

export interface AugmentationPriceProjection {
  readonly projectedPrice: number;
  readonly projectedReputationRequirement: number;
  readonly priceMultiplier: number;
  readonly reputationMultiplier: number;
  readonly explanation: string;
}

export interface AugmentationPricingModel {
  project(input: AugmentationPriceProjectionInput): AugmentationPriceProjection;
  advance(state: AugmentationPricingState, augmentationName: string): AugmentationPricingState;
}

export const BITBURNER_3_0_1_PRICING_DEFAULTS: Readonly<AugmentationPricingConfiguration> = Object.freeze({
  standardPurchaseMultiplier: 1.9,
  neuroFluxLevelMultiplier: 1.14,
  shadowsOfAnarchyPurchaseMultiplier: 7,
  shadowsOfAnarchyReputationMultiplier: 1.3,
});

export function createInitialAugmentationPricingState(): AugmentationPricingState {
  return Object.freeze({
    priorStandardPurchases: 0,
    priorShadowsOfAnarchyPurchases: 0,
    priorPurchasesByAugmentation: Object.freeze({}),
  });
}

export class Bitburner301AugmentationPricingModel implements AugmentationPricingModel {
  public project(input: AugmentationPriceProjectionInput): AugmentationPriceProjection {
    const { augmentationName, configuration, state } = input;
    const priorCopies = state.priorPurchasesByAugmentation[augmentationName] ?? 0;
    let priceMultiplier: number;
    let reputationMultiplier: number;
    let rule: string;

    if (isShadowsOfAnarchyAugmentation(augmentationName)) {
      priceMultiplier = Math.pow(
        configuration.shadowsOfAnarchyPurchaseMultiplier,
        state.priorShadowsOfAnarchyPurchases
      );
      reputationMultiplier = Math.pow(
        configuration.shadowsOfAnarchyReputationMultiplier,
        state.priorShadowsOfAnarchyPurchases
      );
      rule = "Shadows of Anarchy escalation";
    } else {
      const standardMultiplier = Math.pow(
        configuration.standardPurchaseMultiplier,
        state.priorStandardPurchases
      );
      const repeatableMultiplier = augmentationName === NEUROFLUX_GOVERNOR
        ? Math.pow(configuration.neuroFluxLevelMultiplier, priorCopies)
        : 1;

      priceMultiplier = standardMultiplier * repeatableMultiplier;
      reputationMultiplier = repeatableMultiplier;
      rule = augmentationName === NEUROFLUX_GOVERNOR
        ? "standard queued-purchase and NeuroFlux level escalation"
        : "standard queued-purchase escalation";
    }

    return Object.freeze({
      projectedPrice: input.observedPrice * priceMultiplier,
      projectedReputationRequirement: input.observedReputationRequirement * reputationMultiplier,
      priceMultiplier,
      reputationMultiplier,
      explanation: `${rule}; price x${priceMultiplier}, reputation x${reputationMultiplier}.`,
    });
  }

  public advance(state: AugmentationPricingState, augmentationName: string): AugmentationPricingState {
    const priorPurchasesByAugmentation = Object.freeze({
      ...state.priorPurchasesByAugmentation,
      [augmentationName]: (state.priorPurchasesByAugmentation[augmentationName] ?? 0) + 1,
    });
    const isShadowsOfAnarchy = isShadowsOfAnarchyAugmentation(augmentationName);

    return Object.freeze({
      priorStandardPurchases: state.priorStandardPurchases + (isShadowsOfAnarchy ? 0 : 1),
      priorShadowsOfAnarchyPurchases:
        state.priorShadowsOfAnarchyPurchases + (isShadowsOfAnarchy ? 1 : 0),
      priorPurchasesByAugmentation,
    });
  }
}

export function getBitburner301StandardPurchaseMultiplier(sourceFile11Level: number): number {
  const multipliers = [1, 0.96, 0.94, 0.93] as const;
  const normalizedLevel = Number.isInteger(sourceFile11Level)
    ? Math.min(3, Math.max(0, sourceFile11Level))
    : 0;

  return BITBURNER_3_0_1_PRICING_DEFAULTS.standardPurchaseMultiplier * multipliers[normalizedLevel];
}

function isShadowsOfAnarchyAugmentation(name: string): boolean {
  return (SHADOWS_OF_ANARCHY_AUGMENTATIONS as readonly string[]).includes(name);
}
