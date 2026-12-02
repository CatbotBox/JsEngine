import type {Entity, World} from "../../core";
import {SceneRootOrder} from "../../scene/sceneHierarchy";

const NO_ROOTS: readonly Entity[] = [];

function sceneRootsOf(world: World): readonly Entity[] {
    return world.resources.tryGet(SceneRootOrder)?.roots ?? NO_ROOTS;
}

export class UiSceneRootOrderWatch {
    private readonly _laidOut: Entity[] = [];

    public changed(world: World): boolean {
        const roots = sceneRootsOf(world), laidOut = this._laidOut;
        if (roots.length !== laidOut.length) return true;
        for (let i = 0; i < roots.length; i++) {
            if (roots[i] !== laidOut[i]) return true;
        }
        return false;
    }

    public record(world: World): void {
        const roots = sceneRootsOf(world), laidOut = this._laidOut;
        laidOut.length = roots.length;
        for (let i = 0; i < roots.length; i++) laidOut[i] = roots[i];
    }
}
