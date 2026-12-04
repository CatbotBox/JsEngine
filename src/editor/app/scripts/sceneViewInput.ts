import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputEvent, Modifiers, PointerButton, PointerPosition} from "@jsengine/engine/input";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {POINTER_FOCUS, UiDropValidators, UiFocus, UiPointerDowns} from "@jsengine/engine/ui";
import {viewContainsPointer} from "../../model/projectViewPointer";
import {sceneOverlayPointOf} from "../../model/sceneViewArea";
import type {SceneViewModifiers} from "../../model/sceneViewGestures";
import type {ScreenPoint} from "../../model/viewProjection";
import {EditorAppSceneView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSceneDrops} from "./sceneViewDrops";
import type {EditorAppSceneView as BoundSceneView, EditorAppSceneViews} from "./sceneViews";

const NOT_CANCELLED = false;
const CANCELLED = true;
const PRESSED_ON_VIEW = true;
const ANYWHERE_IN_VIEW = false;
const NO_ORIGINS: readonly Entity[] = [];
const NO_POINTER: PointerPosition = {x: 0, y: 0};

function modifiersOf(event: Modifiers): SceneViewModifiers {
    return {command: event.ctrl || event.meta, shift: event.shift, alt: event.alt};
}

function overlayPointOf(view: BoundSceneView, event: PointerPosition): ScreenPoint | undefined {
    return view.area === undefined ? undefined : sceneOverlayPointOf(view.area, event.x, event.y);
}

export class EditorAppSceneInputSystem extends System {
    private readonly _views = this.createEntityQuery([EditorAppSceneView]);
    private readonly _held = new Set<PointerButton>();
    private _captured: BoundSceneView | undefined;
    private _pointer: PointerPosition = NO_POINTER;
    private _drops!: EditorAppSceneDrops;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._views);
        this._drops = new EditorAppSceneDrops(this.world, () => this.world.resources.getOrCreate(EditorAppProject));
        this.world.resources.getOrCreate(UiDropValidators).add(this._drops);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiDropValidators)?.remove(this._drops);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const project = resources.getOrCreate(EditorAppProject);
        const registry = project.sceneViews;
        for (const event of resources.getOrCreate(Input).events) this.route(event, registry);
        this._drops.deliver(this._pointer);
    }

    private route(event: InputEvent, registry: EditorAppSceneViews): void {
        if (event.type === "pointerDown" || event.type === "pointerMove" || event.type === "pointerUp") this._pointer = event;
        switch (event.type) {
            case "pointerDown":
                this.pressed(event.button, event, registry);
                return;
            case "pointerMove": {
                const view = this._captured ?? this.viewAt(registry, event);
                const point = view === undefined ? undefined : overlayPointOf(view, event);
                if (view !== undefined && point !== undefined) view.controller.pointerMove(point, modifiersOf(event));
                return;
            }
            case "pointerUp":
                this._held.delete(event.button);
                if (this._held.size === 0) this.release(NOT_CANCELLED);
                return;
            case "wheel": {
                const view = this._captured === undefined ? this.viewAt(registry, event) : undefined;
                view?.controller.wheel(event.delta);
                return;
            }
            case "keyDown":
            case "keyUp": {
                const view = this.focusedView(registry);
                if (event.type === "keyDown") view?.controller.keyDown(event.key, event.shift);
                else view?.controller.keyUp(event.key, event.shift);
                return;
            }
            case "focus":
                if (event.focused) return;
                for (const view of registry.all) view.controller.blur();
                this._held.clear();
                this.release(CANCELLED);
                return;
            default:
                return;
        }
    }

    private pressed(button: PointerButton, event: PointerPosition & Modifiers, registry: EditorAppSceneViews): void {
        const first = this._held.size === 0;
        this._held.add(button);
        if (!first) return;
        const view = this.viewAt(registry, event, PRESSED_ON_VIEW);
        const point = view === undefined ? undefined : overlayPointOf(view, event);
        if (view === undefined || point === undefined || !view.controller.active) return;
        this._captured = view;
        registry.focusedView = view.view;
        this.world.resources.getOrCreate(UiFocus).focus(view.entity, POINTER_FOCUS);
        view.controller.pointerDown(point, button, modifiersOf(event));
    }

    private release(cancelled: boolean): void {
        const view = this._captured;
        this._captured = undefined;
        view?.controller.pointerUp(cancelled);
    }

    private viewAt(registry: EditorAppSceneViews, event: PointerPosition, pressedOnView: boolean = ANYWHERE_IN_VIEW): BoundSceneView | undefined {
        const origins = this.world.resources.tryGet(UiPointerDowns)?.origins ?? NO_ORIGINS;
        return registry.all.find(view => {
            if (view.area === undefined || !viewContainsPointer(view.area, event.x, event.y)) return false;
            return !pressedOnView || origins.length === 0 || origins.includes(view.entity);
        });
    }

    private focusedView(registry: EditorAppSceneViews): BoundSceneView | undefined {
        const focused = this.world.resources.tryGet(UiFocus)?.focused;
        return registry.all.find(view => view.entity === focused);
    }
}
