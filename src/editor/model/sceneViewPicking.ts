import type {Entity} from "../../engine/core";
import type {EditorWorkspace} from "./editorWorkspace";
import type {ScreenPoint} from "./viewProjection";

export interface SceneClick {
    readonly start: ScreenPoint;
    readonly toggle: boolean;
    readonly add: boolean;
    readonly forEntityPick: boolean;
}

export interface ScenePickCycle {
    readonly point: ScreenPoint;
    readonly hits: readonly Entity[];
}

export type ScenePickSelection = Pick<EditorWorkspace, "selection" | "primary" | "select" | "toggleSelected" | "finishEntityPick">;

function sameEntities(a: readonly Entity[], b: readonly Entity[]): boolean {
    return a.length === b.length && a.every((entity, index) => entity === b[index]);
}

export function applyScenePick(workspace: ScenePickSelection, hits: readonly Entity[], click: SceneClick, previous: ScenePickCycle | undefined, clickSlop: number): ScenePickCycle | undefined {
    if (click.forEntityPick) {
        const picked = hits[0];
        if (picked !== undefined) workspace.finishEntityPick(picked);
        return previous;
    }
    const repeated = previous !== undefined && Math.hypot(previous.point.x - click.start.x, previous.point.y - click.start.y) <= clickSlop && sameEntities(previous.hits, hits);
    const cycle = {point: click.start, hits};
    if (hits.length === 0) {
        if (!click.toggle && !click.add) workspace.select([]);
        return cycle;
    }
    const primary = workspace.primary;
    const index = repeated && primary !== undefined ? (hits.indexOf(primary) + 1) % hits.length : 0;
    const hit = hits[index];
    if (click.toggle) workspace.toggleSelected(hit);
    else if (click.add) workspace.select([...workspace.selection.filter(entity => entity !== hit), hit]);
    else workspace.select([hit]);
    return cycle;
}
