import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {Int} from "../scene/fieldTypeAliases";

export class PlayerSettings extends Resource {
    public rejoinSeconds = 30;
    public mostRejoinTries: Int = 12;
    public moveCodeMinutes = 10;
    public moveCodesEachPlayer: Int = 5;
    public moveTriesEachAddress: Int = 10;
    public moveTriesInTotal: Int = 1_000_000;
    public newPlayersEachAddress: Int = 30;
    public newPlayersInTotal: Int = 3000;
}

export function playerSettingsOf(world: World): PlayerSettings {
    return world.resources.getOrCreate(PlayerSettings);
}
