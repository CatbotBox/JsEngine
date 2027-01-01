import type {Int} from "@jsengine/engine/scene";
import {NO_AUGMENT_CHOICE} from "../player/shipComponents";
import {SwarmConfig} from "../../generated/resources";
import type {ShipModel} from "../../generated/resources";
import {SWARM_CONFIG_FILE} from "../session";

const NOT_PICKED = 0;
const NOT_FOUND = -1;

export function picksOf(picks: readonly Int[], augment: number): number {
    return picks[augment] ?? NOT_PICKED;
}

export function augmentIndexNamed(config: SwarmConfig, name: string): number {
    const index = config.augments.list.findIndex(augment => augment.name === name);
    if (index === NOT_FOUND) throw new Error(`SwarmConfig.shipModels starts a ship with the augment "${name}", which SwarmConfig.augments.list does not name: fix the name in ${SWARM_CONFIG_FILE}`);
    return index;
}

export function effectivePicksOf(config: SwarmConfig, teamPicks: readonly Int[], model: ShipModel): Int[] {
    const picks = config.augments.list.map((_, augment) => picksOf(teamPicks, augment));
    for (const starting of model.startingAugments) picks[augmentIndexNamed(config, starting.augment)] += starting.picks;
    return picks;
}

export function augmentsOwned(picks: readonly Int[]): number {
    let owned = 0;
    for (const count of picks) owned += count;
    return owned;
}

export function samePicks(a: readonly Int[], b: readonly Int[]): boolean {
    const length = Math.max(a.length, b.length);
    for (let i = 0; i < length; i++) if (picksOf(a, i) !== picksOf(b, i)) return false;
    return true;
}

export function isOffered(choice: number): boolean {
    return choice !== NO_AUGMENT_CHOICE;
}

export function sameChoices(shown: readonly Int[], offered: readonly Int[]): boolean {
    let next = 0;
    for (const choice of offered) {
        if (!isOffered(choice)) continue;
        if (shown[next] !== choice) return false;
        next++;
    }
    return next === shown.length;
}
