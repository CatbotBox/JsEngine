import type {Entity} from "@jsengine/engine/core";
import {NOT_IN_TREE} from "@jsengine/engine/ui";
import type {UiTreeIndex} from "@jsengine/engine/ui";
import {NOTHING_COVERED, projectViewArea} from "../../model/projectViewPointer";
import type {ProjectViewArea, ScreenBox} from "../../model/projectViewPointer";
import type {ProjectWorldFrames} from "../../model/projectWorldFrames";

export interface LaidOutRect {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly clipLeft: number;
    readonly clipTop: number;
    readonly clipRight: number;
    readonly clipBottom: number;
}

function scaledBox(box: ScreenBox, rootScale: number): ScreenBox {
    return {left: box.left * rootScale, top: box.top * rootScale, right: box.right * rootScale, bottom: box.bottom * rootScale};
}

export function gameViewArea(rect: LaidOutRect, rootScale: number, frames: ProjectWorldFrames, coveredUnits: readonly ScreenBox[] = NOTHING_COVERED): ProjectViewArea {
    const left = rect.x * rootScale, top = rect.y * rootScale;
    const right = (rect.x + rect.width) * rootScale, bottom = (rect.y + rect.height) * rootScale;
    const visible = {
        left: Math.max(left, rect.clipLeft * rootScale),
        top: Math.max(top, rect.clipTop * rootScale),
        right: Math.min(right, rect.clipRight * rootScale),
        bottom: Math.min(bottom, rect.clipBottom * rootScale),
    };
    const covered = coveredUnits === NOTHING_COVERED ? NOTHING_COVERED : coveredUnits.map(box => scaledBox(box, rootScale));
    return projectViewArea({left, top, right, bottom}, visible, frames.surface, frames.screenUnit, covered);
}

export function laidOutGameViewArea(view: Entity, rect: LaidOutRect, treeOrNone: UiTreeIndex | undefined, frames: ProjectWorldFrames, coveredUnits: readonly ScreenBox[] = NOTHING_COVERED): ProjectViewArea | undefined {
    const node = treeOrNone === undefined ? NOT_IN_TREE : treeOrNone.indexOf(view);
    return treeOrNone === undefined || node === NOT_IN_TREE ? undefined : gameViewArea(rect, treeOrNone.rootScaleOf(node), frames, coveredUnits);
}
