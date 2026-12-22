import {EntityCommandBufferSystem, NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiPointerDowns} from "../input/uiPointerDowns";
import {UiPopup} from "./uiPopup";
import {closeUiPopup, EMITS_CANCEL} from "./uiPopupClose";
import {UiPopupHooks} from "./uiPopupHooks";
import type {UiPopupChainHook} from "./uiPopupHooks";
import {UiPopupKeys} from "./uiPopupKeys";
import {isClippedAway} from "./uiPopupPlacement";
import {isWithinEntity} from "./uiPopupScope";
import {UiRect} from "../node/uiRect";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiPopupPlacementSystem} from "./uiPopupPlacementSystem";
import type {SystemCtor} from "../../core/system";

export class UiPopupDismissSystem extends System {
    private readonly _popups = this.createEntityQuery([UiPopup]);
    private readonly _dismissed: Entity[] = [];
    private _keys!: UiPopupKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._popups);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        resources.getOrCreate(UiPointerDowns);
        this._keys = new UiPopupKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).addAfterTextField(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        const resources = this.world.resources;
        const origins = resources.getOrCreate(UiPointerDowns).origins;
        const chains = resources.tryGet(UiPopupHooks)?.chains;
        const dismissed = this._dismissed;
        dismissed.length = 0;
        this._popups.stream({read: {popup: UiPopup}}, {includeEntity: true}).consume(({entity, popup}) => {
            if (!popup.closing && (this.lostAnchor(popup.anchor) || this.anchorClippedAway(popup.anchor) || (popup.dismissOnOutsidePress && this.pressedOutside(origins, entity, popup.anchor, chains)))) dismissed.push(entity);
        });
        for (let i = 0; i < dismissed.length; i++) closeUiPopup(this.world, dismissed[i], EMITS_CANCEL);
    }

    private lostAnchor(anchor: Entity): boolean {
        return anchor !== NULL_ENTITY && !this.entityManager.exists(anchor);
    }

    private anchorClippedAway(anchor: Entity): boolean {
        if (anchor === NULL_ENTITY) return false;
        const rect = this.entityManager.getComponent<UiRect>(anchor, UiRect);
        return rect !== undefined && isClippedAway(rect);
    }

    private pressedOutside(origins: readonly Entity[], popup: Entity, anchor: Entity, chains: UiPopupChainHook | undefined): boolean {
        for (let i = 0; i < origins.length; i++) {
            const origin = origins[i];
            if (!isWithinEntity(this.world, origin, popup) && !isWithinEntity(this.world, origin, anchor) && !chains?.holdsPress(origin, popup)) return true;
        }
        return false;
    }
}

export const UI_POPUP_SYSTEMS: readonly SystemCtor<System>[] = [UiPopupDismissSystem, UiPopupPlacementSystem];
