import type {Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiSize} from "@jsengine/engine/ui";
import {drawsInCells} from "../look/uiSpace";

const EMPTY = 0;
const FULL = 1;

export function fillTrack(world: World, track: Entity, fill: Entity, fraction: number, color: TextColor): void {
    const entities = world.entityManager, trackSize = entities.getComponent<UiSize>(track, UiSize);
    const fillSize = entities.getComponent<UiSize>(fill, UiSize), box = entities.getComponent<UiBox>(fill, UiBox);
    if (trackSize === undefined || fillSize === undefined || box === undefined) return;
    const columns = trackSize.width * Math.min(FULL, Math.max(EMPTY, fraction)), width = drawsInCells(world) ? Math.ceil(columns) : columns;
    if (fillSize.width !== width) fillSize.width = width;
    if (box.background !== color) box.background = color;
}
