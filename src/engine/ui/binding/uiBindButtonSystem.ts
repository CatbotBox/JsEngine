import {NULL_ENTITY} from "../../core";
import type {Entity} from "../../core";
import type {System, SystemCtor} from "../../core/system";
import {Gamepads} from "../../input/gamepads";
import {PointerButton} from "../../input/pointerButton";
import {UiControlSystem} from "../input/uiControlSystem";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiText} from "../node/uiText";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiBindButton} from "./uiBindButton";
import {UiBindButtonState} from "./uiBindButtonState";
import type {UiCapturedInput} from "./uiCapturedInput";
import {UiGamepadListener, UNKNOWN_PAD_LAYOUT} from "./uiGamepadListener";
import {UiKeyListener} from "./uiKeyListener";

const NO_POSITION = 0;

export class UiBindButtonSystem extends UiControlSystem {
    private readonly _keys = new UiKeyListener();
    private readonly _pads = new UiGamepadListener();
    private _listening: Entity = NULL_ENTITY;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.world.resources.getOrCreate(UiEvents);
        this.world.resources.getOrCreate(UiFocus);
    }

    override onDisable(): void {
        super.onDisable();
        this.stopListening();
    }

    protected override onDestroy(): void {
        this.stopListening();
        super.onDestroy();
    }

    onUpdate() {
        const events = this.world.resources.getOrCreate(UiEvents);
        const clicked = events.of("click").filter(({button}) => button === PointerButton.Left).map(({target}) => target);
        const listening = this._listening;
        if (listening !== NULL_ENTITY) this.listen(events, listening, clicked.includes(listening));
        for (const entity of clicked) {
            if (entity !== listening && this.bindButtonOf(entity) !== undefined) this.beginListening(entity);
        }
    }

    private listen(events: UiEvents, entity: Entity, clickedAgain: boolean): void {
        const settings = this.bindButtonOf(entity);
        if (settings === undefined) {
            this.stopListening();
            return;
        }
        const captured = this._keys.captured ?? this.heardFromPads(entity, settings);
        const lostFocus = this.world.resources.getOrCreate(UiFocus).focused !== entity;
        if (captured !== undefined) this.finish(events, entity, captured);
        else if (clickedAgain || lostFocus || this._keys.cancelled) this.cancel(events, entity);
    }

    private heardFromPads(entity: Entity, settings: Readonly<UiBindButton>): UiCapturedInput | undefined {
        const gamepads = settings.takesGamepad ? this.world.resources.tryGet(Gamepads) : undefined;
        const heard = gamepads === undefined ? undefined : this._pads.heard(gamepads);
        if (heard !== UNKNOWN_PAD_LAYOUT) return heard;
        this.showText(entity, settings.unknownPadPrompt);
        return undefined;
    }

    private beginListening(entity: Entity): void {
        const settings = this.bindButtonOf(entity)!, state = this.stateOf(entity);
        const resources = this.world.resources;
        state.listening = true;
        state.captured = undefined;
        state.idleText = this.entityManager.getComponent<UiText>(entity, UiText)!.text;
        this._keys.begin(settings);
        this._pads.begin(resources.tryGet(Gamepads));
        this._listening = entity;
        resources.getOrCreate(UiKeyHandlers).giveKeyboardTo(this._keys);
        resources.getOrCreate(UiFocus).focus(entity);
        this.showText(entity, settings.prompt);
    }

    private finish(events: UiEvents, entity: Entity, captured: UiCapturedInput): void {
        this.stopListening();
        this.stateOf(entity).captured = captured;
        events.emit("change", entity, entity, NO_POSITION, NO_POSITION);
    }

    private cancel(events: UiEvents, entity: Entity): void {
        this.stopListening();
        events.emit("cancel", entity, entity, NO_POSITION, NO_POSITION);
    }

    private stopListening(): void {
        const entity = this._listening;
        this._listening = NULL_ENTITY;
        this.world.resources.tryGet(UiKeyHandlers)?.takeKeyboardFrom(this._keys);
        if (entity === NULL_ENTITY || !this.entityManager.exists(entity)) return;
        const state = this.entityManager.getComponent<UiBindButtonState>(entity, UiBindButtonState);
        if (state === undefined) return;
        state.listening = false;
        this.showText(entity, state.idleText);
    }

    private showText(entity: Entity, shown: string): void {
        const text = this.entityManager.getComponent<UiText>(entity, UiText);
        if (text !== undefined && text.text !== shown) text.text = shown;
    }

    private bindButtonOf(entity: Entity): UiBindButton | undefined {
        return acceptsUiInput(this.entityManager, entity) ? this.entityManager.getComponent<UiBindButton>(entity, UiBindButton) : undefined;
    }

    private stateOf(entity: Entity): UiBindButtonState {
        return this.entityManager.getComponent<UiBindButtonState>(entity, UiBindButtonState)!;
    }
}

export const UI_BIND_BUTTON_SYSTEMS: readonly SystemCtor<System>[] = [UiBindButtonSystem];
