import {NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UiButton, UiLayout, UiSize} from "@jsengine/engine/ui";
import {SwarmUiFitSystem} from "./uiFitSystem";
import {drawsInCells} from "./uiSpace";
import {SwarmTitleSurroundingsSystem} from "../title/titleSurroundings";

const BUTTON_ROWS = {write: {button: UiButton}};
const LAYOUT_ROWS = {write: {layout: UiLayout}};
const SIZE_ROWS = {write: {size: UiSize}};
const EVERY_NODE = {includeDisabled: true} as const;

export class SwarmCellRowsSystem extends System {
    private _buttons = this.createEntityQuery([UiButton]);
    private _layouts = this.createEntityQuery([UiLayout]);
    private _sizes = this.createEntityQuery([UiSize]);

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmUiFitSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SwarmTitleSurroundingsSystem];
    }

    onUpdate(): void {
        if (!drawsInCells(this.world)) return;
        this._buttons.stream(BUTTON_ROWS, EVERY_NODE).forEach(({button}) => {
            if (button.paddingY === undefined || Number.isInteger(button.paddingY)) return Unchanged;
            button.paddingY = Math.floor(button.paddingY);
            return undefined;
        });
        this._layouts.stream(LAYOUT_ROWS, EVERY_NODE).forEach(({layout}) => {
            if (Number.isInteger(layout.gap)) return Unchanged;
            layout.gap = Math.round(layout.gap);
            return undefined;
        });
        this._sizes.stream(SIZE_ROWS, EVERY_NODE).forEach(({size}) => {
            if (Number.isInteger(size.height) && Number.isInteger(size.minHeight)) return Unchanged;
            size.height = Math.ceil(size.height);
            size.minHeight = Math.ceil(size.minHeight);
            return undefined;
        });
    }
}
