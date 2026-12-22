import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiEvents} from "../input/uiEvents";
import {UiControlSystem} from "../input/uiControlSystem";
import {UiInteractable} from "../input/uiInteractable";
import {UiToggle} from "./uiToggle";
import {UiToggleDrawer} from "./uiToggleDrawer";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiToggleLookSystem} from "./uiToggleLookSystem";
import type {System, SystemCtor} from "../../core/system";

export class UiToggleSystem extends UiControlSystem {
    private readonly _toggles = this.createEntityQuery([UiToggle]);
    private readonly _drawer = new UiToggleDrawer(this);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._toggles);
        this.world.resources.getOrCreate(UiEvents);
        this.useDrawer(this._drawer);
    }

    onUpdate() {
        const events = this.world.resources.getOrCreate(UiEvents);
        const clicks = events.of("click");
        for (let i = 0; i < clicks.length; i++) {
            const click = clicks[i];
            if (click.button !== PointerButton.Left) continue;
            const toggle = this.flippableToggle(click.target);
            if (toggle === undefined) continue;
            toggle.on = toggle.mixed || !toggle.on;
            toggle.mixed = false;
            events.emit("change", click.target, click.origin, click.x, click.y);
        }
    }

    private flippableToggle(entity: Entity): UiToggle | undefined {
        const entityManager = this.entityManager;
        if (!entityManager.exists(entity) || !entityManager.isEnabled(entity)) return undefined;
        if (entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true) return undefined;
        return entityManager.getComponent<UiToggle>(entity, UiToggle);
    }
}

export const UI_TOGGLE_SYSTEMS: readonly SystemCtor<System>[] = [UiToggleSystem, UiToggleLookSystem];
