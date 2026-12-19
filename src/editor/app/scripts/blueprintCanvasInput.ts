import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {InputEvent, Modifiers, PointerButton, PointerPosition} from "@jsengine/engine/input";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {POINTER_FOCUS, UiEvents, UiFocus, UiKeyHandlers, UiPointerDowns} from "@jsengine/engine/ui";
import {parentEntityOf} from "@jsengine/engine/scene";
import type {BlueprintCanvasController, BlueprintNodeFieldTarget} from "../../model/blueprints";
import type {SceneViewModifiers} from "../../model/sceneViewGestures";
import {EditorAppBlueprintKeys} from "./blueprintCanvasKeys";
import {EditorAppBlueprintCanvas, EditorAppBlueprintLiteral, EditorAppBlueprintLiterals, EditorAppBlueprintSetting} from "./blueprintComponents";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";
import {isWithinEntity, isWithinMarked} from "./entityAncestry";

const NO_ORIGINS: readonly Entity[] = [];

function modifiersOf(event: Modifiers): SceneViewModifiers {
    return {command: event.ctrl || event.meta, shift: event.shift, alt: event.alt};
}

export class EditorAppBlueprintInputSystem extends System {
    private readonly _canvases = this.createEntityQuery([EditorAppBlueprintCanvas]);
    private readonly _held = new Set<PointerButton>();
    private _captured: BlueprintCanvasController | undefined;
    private _hovering = false;
    private _keys!: EditorAppBlueprintKeys;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintViewSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._canvases);
        this._keys = new EditorAppBlueprintKeys(this.world);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const blueprints = resources.getOrCreate(EditorAppProject).blueprints;
        const canvas = blueprints.canvas();
        if (this._captured !== undefined && this._captured !== canvas) this.release();
        if (canvas === undefined) {
            this._held.clear();
            return;
        }
        for (const event of resources.getOrCreate(Input).events) this.route(event, blueprints, canvas);
        if (this._captured === undefined) this.zoomByWheel(blueprints, canvas);
    }

    private zoomByWheel(blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController): void {
        const placement = blueprints.placement;
        for (const event of this.world.resources.tryGet(UiEvents)?.of("wheel") ?? []) {
            const point = placement.localPointOfUi(event.x, event.y);
            if (event.target === placement.canvas && point !== undefined) canvas.zoom.wheel(event.delta, point);
        }
    }

    private route(event: InputEvent, blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController): void {
        if (event.type === "pointerDown") this.pressed(event.button, event, blueprints, canvas);
        else if (event.type === "pointerMove") this.moved(event, blueprints, canvas);
        else if (event.type === "pointerUp") this.released(event.button, event, blueprints, canvas);
        else if (event.type === "focus" && !event.focused) this.release();
    }

    private released(button: PointerButton, event: PointerPosition, blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController): void {
        this._held.delete(button);
        const point = blueprints.placement.localPoint(event.x, event.y);
        if (this._held.size > 0 || this._captured === undefined || point === undefined) return;
        this._captured = undefined;
        canvas.pointerUp(point);
    }

    private moved(event: PointerPosition, blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController): void {
        const placement = blueprints.placement, point = placement.localPoint(event.x, event.y);
        if (point === undefined) return;
        if (this._captured !== undefined || placement.contains(event.x, event.y)) {
            this._hovering = true;
            canvas.pointerMove(point);
        } else if (this._hovering) {
            this._hovering = false;
            canvas.pointerLeave();
        }
    }

    private pressed(button: PointerButton, event: PointerPosition & Modifiers, blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController): void {
        const first = this._held.size === 0;
        this._held.add(button);
        const placement = blueprints.placement, point = placement.localPoint(event.x, event.y);
        if (!first || point === undefined || !placement.contains(event.x, event.y)) return;
        const origins = this.world.resources.tryGet(UiPointerDowns)?.origins ?? NO_ORIGINS;
        if (origins.length > 0 && !origins.some(origin => isWithinEntity(this.world, origin, placement.canvas))) return;
        if (origins.some(origin => isWithinMarked(this.world, origin, EditorAppBlueprintLiterals))) return;
        this._captured = canvas;
        blueprints.focused = true;
        blueprints.inspect();
        this.world.resources.getOrCreate(UiFocus).focus(placement.canvas, POINTER_FOCUS);
        canvas.pointerDown(point, button, modifiersOf(event), this.fieldUnder(origins, placement.canvas));
    }

    private fieldUnder(origins: readonly Entity[], canvas: Entity): BlueprintNodeFieldTarget | undefined {
        const entityManager = this.entityManager;
        for (const origin of origins) {
            for (let node: Entity | undefined = origin; node !== undefined && node !== canvas && entityManager.exists(node); node = parentEntityOf(this.world, node)) {
                const literal = entityManager.getComponent<EditorAppBlueprintLiteral>(node, EditorAppBlueprintLiteral);
                if (literal !== undefined) return {nodeId: literal.node, pin: literal.pin};
                const setting = entityManager.getComponent<EditorAppBlueprintSetting>(node, EditorAppBlueprintSetting);
                if (setting !== undefined) return {nodeId: setting.node, setting: setting.setting};
            }
        }
        return undefined;
    }

    private release(): void {
        this._held.clear();
        this._captured?.cancel();
        this._captured = undefined;
    }
}
