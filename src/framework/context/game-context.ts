import type { NS } from "@ns";
import { AugmentationRepository } from "../augmentations/augmentation-repository"; 

export class GameContext {

    public readonly augmentations: AugmentationRepository;
    // public readonly player: PlayerRepository;
    // public readonly factions: FactionRepository;
    // public readonly servers: ServerRepository;

    constructor(ns: NS) {

        this.augmentations = new AugmentationRepository(ns);
        // this.player = new PlayerRepository(ns);
        // this.factions = new FactionRepository(ns);
        // this.servers = new ServerRepository(ns);
    }
} 