import {NULL_ENTITY, System} from "../../core";
import type {SystemCtor} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiEvents} from "../input/uiEvents";
import {UiFoldout} from "./uiFoldout";
import {UiFoldoutKeys} from "./uiFoldoutKeys";
import {setUiFoldoutOpen} from "./uiFoldoutOpening";
import {foldoutOfHeader} from "./uiFoldoutPart";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiFoldoutLookSystem} from "./uiFoldoutLookSystem";

export class UiFoldoutSystem extends System {
    private readonly _foldouts = this.createEntityQuery([UiFoldout]);
    private _keys!: UiFoldoutKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._foldouts);
        this.world.resources.getOrCreate(UiEvents);
        this._keys = new UiFoldoutKeys(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        const clicks = this.world.resources.getOrCreate(UiEvents).of("click");
        for (let i = 0; i < clicks.length; i++) {
            const click = clicks[i];
            if (click.button !== PointerButton.Left || !acceptsUiInput(this.entityManager, click.target)) continue;
            const foldout = foldoutOfHeader(this.world, click.target);
            if (foldout === NULL_ENTITY) continue;
            const open = this.entityManager.getComponent<UiFoldout>(foldout, UiFoldout)!.open;
            setUiFoldoutOpen(this.world, foldout, !open, click.origin, click.x, click.y);
        }
    }
}

export const UI_FOLDOUT_SYSTEMS: readonly SystemCtor<System>[] = [UiFoldoutSystem, UiFoldoutLookSystem];
