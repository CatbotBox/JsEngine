import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {Input, Key} from "@jsengine/engine/input";
import type {InputEvent, Modifiers, PointerButton} from "@jsengine/engine/input";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {POINTER_FOCUS, UiFocus, UiKeyHandlers, UiPointerDowns} from "@jsengine/engine/ui";
import type {SceneViewModifiers} from "../../model/sceneViewGestures";
import type {UiViewController} from "../../model/uiViewController";
import {EditorAppUiView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppUiViewKeys} from "./uiViewKeys";
import {EditorAppUiViewSystem} from "./uiViewPanel";
import type {EditorAppUiViews} from "./uiViews";

const NOT_CANCELLED = false;
const CANCELLED = true;
const NO_ORIGINS: readonly Entity[] = [];

function modifiersOf(event: Modifiers): SceneViewModifiers {
    return {command: event.ctrl || event.meta, shift: event.shift, alt: event.alt};
}

export class EditorAppUiViewInputSystem extends EditorAppSystem {
    private readonly _views = this.createEntityQuery([EditorAppUiView]);
    private readonly _held = new Set<PointerButton>();
    private _captured = false;
    private _keys!: EditorAppUiViewKeys;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppUiViewSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this._keys = new EditorAppUiViewKeys(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const state = resources.getOrCreate(EditorAppProject).uiView;
        const controller = state.controller;
        if (controller === undefined) return;
        for (const event of resources.getOrCreate(Input).events) this.route(event, state, controller);
    }

    private route(event: InputEvent, state: EditorAppUiViews, controller: UiViewController): void {
        switch (event.type) {
            case "pointerDown":
                this.pressed(event.button, event, state, controller);
                return;
            case "pointerMove": {
                const point = state.localPoint(event.x, event.y);
                if (point !== undefined && (this._captured || state.contains(event.x, event.y))) controller.pointerMove(point);
                return;
            }
            case "pointerUp":
                this._held.delete(event.button);
                if (this._held.size === 0) this.release(controller, NOT_CANCELLED);
                return;
            case "wheel": {
                const point = state.localPoint(event.x, event.y);
                if (point !== undefined && !this._captured && state.contains(event.x, event.y)) controller.wheel(event.delta, point);
                return;
            }
            case "keyDown":
                if (event.key === Key.Escape && controller.busy) {
                    this._held.clear();
                    this._captured = false;
                    controller.cancel();
                }
                return;
            case "focus":
                if (event.focused) return;
                this._held.clear();
                this.release(controller, CANCELLED);
                return;
            default:
                return;
        }
    }

    private pressed(button: PointerButton, event: {readonly x: number, readonly y: number} & Modifiers, state: EditorAppUiViews, controller: UiViewController): void {
        const first = this._held.size === 0;
        this._held.add(button);
        if (!first || state.stage === undefined || !state.contains(event.x, event.y) || !controller.active) return;
        const origins = this.world.resources.tryGet(UiPointerDowns)?.origins ?? NO_ORIGINS;
        if (origins.length > 0 && !origins.includes(state.stage)) return;
        const point = state.localPoint(event.x, event.y);
        if (point === undefined) return;
        this._captured = true;
        this.world.resources.getOrCreate(UiFocus).focus(state.stage, POINTER_FOCUS);
        controller.pointerDown(point, button, modifiersOf(event));
    }

    private release(controller: UiViewController, cancelled: boolean): void {
        if (!this._captured) return;
        this._captured = false;
        controller.pointerUp(cancelled);
    }
}
