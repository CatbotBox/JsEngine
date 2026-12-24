import type {World} from "@jsengine/engine/core";
import {rectOf, rowsToSee} from "../page/pagePosition";
import type {Reader} from "../shell/reader";
import {shownPartOf} from "./worldSight";

const SEEN_ENOUGH = 0.5;

export function scrollToWorld(world: World, reader: Reader, index: number): void {
    const {shown} = reader, surface = shown?.built.worlds[index]?.surface;
    if (shown === undefined || surface === undefined) return;
    const view = rectOf(world, shown.scroller), rect = rectOf(world, surface);
    if (view === undefined || rect === undefined || shownPartOf(view, rect) >= SEEN_ENOUGH) return;
    reader.wantedRows = rowsToSee(world, shown.scroller, rect);
}
