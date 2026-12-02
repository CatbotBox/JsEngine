import {ComponentType} from "../../core";
import type {Entity, World} from "../../core";
import {untrackedComponentOf} from "../../scene/sceneHierarchy";
import {UiBlocksGameInput} from "../input/uiBlocksGameInput";
import {UiScale} from "./uiScale";
import {DEFAULT_UI_SORT_ORDER, UiSortOrder} from "./uiSortOrder";

export class UiRootSettings {
    private _scale: number | undefined = undefined;
    private _sortOrder: number | undefined = undefined;
    private _blocksGameInput = false;

    public get sortOrder(): number {
        return this._sortOrder ?? DEFAULT_UI_SORT_ORDER;
    }

    public get blocksGameInput(): boolean {
        return this._blocksGameInput;
    }

    public requestedScale(displayScale: number): number {
        return this._scale ?? displayScale;
    }

    public inheritFrom(world: World, entity: Entity): void {
        this._scale ??= untrackedComponentOf<UiScale>(world, entity, ComponentType.of(UiScale))?.scale;
        this._sortOrder ??= untrackedComponentOf<UiSortOrder>(world, entity, ComponentType.of(UiSortOrder))?.order;
        this._blocksGameInput ||= untrackedComponentOf<UiBlocksGameInput>(world, entity, ComponentType.of(UiBlocksGameInput)) !== undefined;
    }
}
