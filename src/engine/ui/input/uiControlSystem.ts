import {System} from "../../core";
import {UiContentDrawers} from "../node/uiContentDrawers";
import type {UiContentDrawer} from "../node/uiContentDrawers";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiKeyHandlers} from "./uiKeyHandlers";
import type {UiKeyHandler} from "./uiKeyHandlers";

export abstract class UiControlSystem extends System {
    private readonly _usedDrawers: UiContentDrawer[] = [];
    private readonly _usedKeys: UiKeyHandler[] = [];

    override systemGroup() {
        return UiInputSystemGroup;
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        for (const drawer of this._usedDrawers) resources.tryGet(UiContentDrawers)?.remove(drawer);
        for (const keys of this._usedKeys) resources.tryGet(UiKeyHandlers)?.remove(keys);
    }

    protected useDrawer(drawer: UiContentDrawer): void {
        this.world.resources.getOrCreate(UiContentDrawers).add(drawer);
        this._usedDrawers.push(drawer);
    }

    protected useKeys(keys: UiKeyHandler): void {
        this.world.resources.getOrCreate(UiKeyHandlers).add(keys);
        this._usedKeys.push(keys);
    }

    protected useKeysAfterTextField(keys: UiKeyHandler): void {
        this.world.resources.getOrCreate(UiKeyHandlers).addAfterTextField(keys);
        this._usedKeys.push(keys);
    }
}
