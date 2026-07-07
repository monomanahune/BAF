import type {
    AugmentationName,
    FactionName,
} from "../types/game-types";

export class Augmentation {

    constructor(
        public readonly name: AugmentationName,
        public readonly factions: FactionName[],
        public readonly price: number,
        public readonly reputation: number,
        public readonly prerequisites: AugmentationName[]
    ) {
    }

}