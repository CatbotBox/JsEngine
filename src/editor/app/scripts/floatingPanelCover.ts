import {ComponentType, EntityQuery} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {parentEntityOf, untrackedComponentOf} from "@jsengine/engine/scene";
import {DEFAULT_UI_SORT_ORDER, UiRect, UiSortOrder} from "@jsengine/engine/ui";
import {NOTHING_COVERED} from "../../model/projectViewPointer";
import type {ScreenBox} from "../../model/projectViewPointer";
import {EditorAppFloatingPanel} from "./floatingPanelComponents";

const ROOT_COMPONENTS = {read: {rect: UiRect, sortOrder: UiSortOrder}};

export function uiRootSortOrderOf(world: World, entity: Entity): number {
    let root = entity;
    for (let parent = parentEntityOf(world, root); parent !== undefined; parent = parentEntityOf(world, root)) root = parent;
    return untrackedComponentOf<UiSortOrder>(world, root, ComponentType.of(UiSortOrder))?.order ?? DEFAULT_UI_SORT_ORDER;
}

export class FloatingPanelCover {
    private readonly _roots: EntityQuery<[typeof EditorAppFloatingPanel, typeof UiRect, typeof UiSortOrder]>;

    public constructor(private readonly _world: World) {
        this._roots = new EntityQuery(_world, [EditorAppFloatingPanel, UiRect, UiSortOrder]);
    }

    public unitBoxesOver(view: Entity): readonly ScreenBox[] {
        const viewOrder = uiRootSortOrderOf(this._world, view);
        const boxes: ScreenBox[] = [];
        this._roots.stream(ROOT_COMPONENTS).consume(({rect, sortOrder}) => {
            if (sortOrder.order > viewOrder) boxes.push({left: rect.x, top: rect.y, right: rect.x + rect.width, bottom: rect.y + rect.height});
        });
        return boxes.length === 0 ? NOTHING_COVERED : boxes;
    }
}
