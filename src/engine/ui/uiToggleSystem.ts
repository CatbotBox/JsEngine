import {System} from "../core";
import type {Entity} from "../core";
import {PointerButton} from "../input/pointerButton";
import {UiContentDrawers} from "./uiContentDrawers";
import {UiEvents} from "./uiEvents";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiInteractable} from "./uiInteractable";
import {UI_TOGGLE_PRIORITY} from "./uiSystemPriorities";
import {UiToggle} from "./uiToggle";
import {UiToggleDrawer} from "./uiToggleDrawer";

export class UiToggleSystem extends System {
    private readonly _toggles = this.createEntityQuery([UiToggle]);
    private readonly _drawer = new UiToggleDrawer(this);

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override priority(): number {
        return UI_TOGGLE_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._toggles);
        this.world.resources.getOrCreate(UiEvents);
        this.world.resources.getOrCreate(UiContentDrawers).add(this._drawer);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiContentDrawers)?.remove(this._drawer);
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
