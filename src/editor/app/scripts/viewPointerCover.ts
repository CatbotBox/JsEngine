import {ComponentType} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {parentEntityOf, untrackedComponentOf} from "@jsengine/engine/scene";
import {DEFAULT_UI_SORT_ORDER, NOT_IN_TREE, rootSlotOf, UI_HIT_TEST_MODES, UiHitTest, UiRect, UiSortOrder, UiTreeIndex} from "@jsengine/engine/ui";
import {NOTHING_COVERED} from "../../model/projectViewPointer";
import type {ScreenBox} from "../../model/projectViewPointer";

export function uiRootSortOrderOf(world: World, entity: Entity): number {
    let root = entity;
    for (let parent = parentEntityOf(world, root); parent !== undefined; parent = parentEntityOf(world, root)) root = parent;
    return untrackedComponentOf<UiSortOrder>(world, root, ComponentType.of(UiSortOrder))?.order ?? DEFAULT_UI_SORT_ORDER;
}

function ignoresPointer(world: World, root: Entity): boolean {
    return untrackedComponentOf<UiHitTest>(world, root, ComponentType.of(UiHitTest))?.mode === UI_HIT_TEST_MODES.never;
}

export class ViewPointerCover {
    public constructor(private readonly _world: World) {
    }

    public unitBoxesOver(view: Entity): readonly ScreenBox[] {
        const world = this._world, tree = world.resources.tryGet(UiTreeIndex);
        const node = tree === undefined ? NOT_IN_TREE : tree.indexOf(view);
        if (tree === undefined || node === NOT_IN_TREE) return NOTHING_COVERED;
        const roots = tree.roots, entities = tree.entities, scales = tree.rootScales;
        const viewSlot = rootSlotOf(tree, node), viewScale = tree.scaleOf(node);
        let boxes: ScreenBox[] | undefined;
        for (let slot = viewSlot + 1; slot < roots.length; slot++) {
            const root = entities[roots[slot]];
            const rect = untrackedComponentOf<UiRect>(world, root, ComponentType.of(UiRect));
            if (rect === undefined || ignoresPointer(world, root)) continue;
            const toViewUnits = scales[slot] / viewScale;
            (boxes ??= []).push({left: rect.x * toViewUnits, top: rect.y * toViewUnits, right: (rect.x + rect.width) * toViewUnits, bottom: (rect.y + rect.height) * toViewUnits});
        }
        return boxes ?? NOTHING_COVERED;
    }
}
