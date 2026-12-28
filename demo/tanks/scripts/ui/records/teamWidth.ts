import type {Entity, World} from "@jsengine/engine/core";
import {UiSize} from "@jsengine/engine/ui";
import {TanksTeamWidth} from "./onlineRecordsComponents";

export function widenForTeams(world: World, entity: Entity, showsTeams: boolean): void {
    const entities = world.entityManager, widths = entities.getComponent<TanksTeamWidth>(entity, TanksTeamWidth), size = entities.getComponent<UiSize>(entity, UiSize);
    if (widths === undefined || size === undefined) return;
    const width = showsTeams ? widths.teamWidth : widths.playerWidth;
    if (size.width !== width) size.width = width;
}
