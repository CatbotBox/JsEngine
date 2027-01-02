import {NULL_ENTITY, System} from "../../core";
import type {SystemCtor} from "../../core";
import {Input} from "../../input/input";
import {UiFocus} from "../input/uiFocus";
import {UiFocusSystem} from "../input/uiFocusSystem";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiPointerSystem} from "../input/uiPointerSystem";
import {isTabTraversal} from "../input/uiTabOrder";
import {UiCodeAreaKeys} from "./uiCodeAreaKeys";

export class UiCodeAreaTabSystem extends System {
    private _keys!: UiCodeAreaKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiPointerSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiFocusSystem];
    }

    protected onCreate() {
        this._keys = new UiCodeAreaKeys(this.world);
    }

    override onDisable(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.takeKeyboardFrom(this._keys);
    }

    onUpdate() {
        const {resources} = this.world, focused = resources.tryGet(UiFocus)?.focused ?? NULL_ENTITY, handlers = resources.getOrCreate(UiKeyHandlers);
        handlers.takeKeyboardFrom(this._keys);
        const takesTab = handlers.keyboardTaker === undefined && this._keys.isCodeArea(focused) && resources.getOrCreate(Input).events.some(event => event.type === "keyDown" && isTabTraversal(event));
        if (takesTab) handlers.giveKeyboardTo(this._keys.takeFor(focused));
    }
}
