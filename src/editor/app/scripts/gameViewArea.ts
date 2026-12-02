import type {Entity} from "@jsengine/engine/core";
import {NOT_IN_TREE} from "@jsengine/engine/ui";
import type {UiTreeIndex} from "@jsengine/engine/ui";
import {projectViewArea} from "../../model/projectViewPointer";
import type {ProjectViewArea} from "../../model/projectViewPointer";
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

export function gameViewArea(rect: LaidOutRect, rootScale: number, frames: ProjectWorldFrames): ProjectViewArea {
    const left = rect.x * rootScale, top = rect.y * rootScale;
    const right = (rect.x + rect.width) * rootScale, bottom = (rect.y + rect.height) * rootScale;
    const visible = {
        left: Math.max(left, rect.clipLeft * rootScale),
        top: Math.max(top, rect.clipTop * rootScale),
        right: Math.min(right, rect.clipRight * rootScale),
        bottom: Math.min(bottom, rect.clipBottom * rootScale),
    };
    return projectViewArea({left, top, right, bottom}, visible, frames.surface, frames.screenUnit);
}

export function laidOutGameViewArea(view: Entity, rect: LaidOutRect, treeOrNone: UiTreeIndex | undefined, frames: ProjectWorldFrames): ProjectViewArea | undefined {
    const node = treeOrNone === undefined ? NOT_IN_TREE : treeOrNone.indexOf(view);
    return treeOrNone === undefined || node === NOT_IN_TREE ? undefined : gameViewArea(rect, treeOrNone.rootScaleOf(node), frames);
}
