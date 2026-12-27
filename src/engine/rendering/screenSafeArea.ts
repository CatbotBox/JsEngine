import {Resource} from "../core";
import type {World} from "../core";
import {NO_COVERED_SCREEN_EDGES, sameCoveredEdges} from "./coveredScreenEdges";
import type {CoveredScreenEdges} from "./coveredScreenEdges";

export class ScreenSafeArea extends Resource implements CoveredScreenEdges {
    private _covered = NO_COVERED_SCREEN_EDGES;

    public get covered(): CoveredScreenEdges {
        return this._covered;
    }

    public get left(): number {
        return this._covered.left;
    }

    public get top(): number {
        return this._covered.top;
    }

    public get right(): number {
        return this._covered.right;
    }

    public get bottom(): number {
        return this._covered.bottom;
    }

    public cover({left, top, right, bottom}: CoveredScreenEdges): void {
        this._covered = {left, top, right, bottom};
    }
}

export function coveredScreenEdgesOf(world: World): CoveredScreenEdges {
    return world.resources.tryGet(ScreenSafeArea)?.covered ?? NO_COVERED_SCREEN_EDGES;
}

export function coverScreenEdges(world: World, covered: CoveredScreenEdges): void {
    if (sameCoveredEdges(coveredScreenEdgesOf(world), covered)) return;
    world.resources.getOrCreate(ScreenSafeArea).cover(covered);
}
