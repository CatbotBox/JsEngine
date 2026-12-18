import {NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {openUiPicker, UiEvents, UiFocus, UiKeyHandlers, UiOffset, UiPicker, UiPickerState} from "@jsengine/engine/ui";
import {addPaletteNode, graphPaletteOf, paletteChoices} from "../../model/blueprints";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintPalette} from "./blueprintComponents";
import {BlueprintPaletteBrowser} from "./blueprintPaletteBrowser";
import {EditorAppBlueprintPaletteKeys} from "./blueprintPaletteKeys";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import type {EditorAppBlueprints, PendingBlueprintPalette} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";

const PICKER_COMPONENTS = {read: {state: UiPickerState}, write: {picker: UiPicker, offset: UiOffset}};
const WITH_ENTITY = {includeEntity: true as const};
const EVERY_ENTRY = "";

export class EditorAppBlueprintPaletteSystem extends System {
    private readonly _pickers = this.createEntityQuery([EditorAppBlueprintPalette, UiPicker, UiPickerState, UiOffset]);
    private readonly _browser = new BlueprintPaletteBrowser();
    private _keys!: EditorAppBlueprintPaletteKeys;
    private _shown: PendingBlueprintPalette | undefined;
    private _wasOpen = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintViewSystem, EditorAppBlueprintInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._pickers);
        this._keys = new EditorAppBlueprintPaletteKeys(this.world, this._browser);
        this.world.resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate(): void {
        const blueprints = this.world.resources.getOrCreate(EditorAppProject).blueprints;
        const events = this.world.resources.tryGet(UiEvents);
        this._pickers.stream(PICKER_COMPONENTS, WITH_ENTITY).consume(({entity, state, picker, offset}) => {
            let browsed = false;
            for (const submit of events?.of("submit") ?? []) {
                if (submit.target === entity) browsed = this.choose(submit.index, picker, blueprints) || browsed;
            }
            const open = state.popup !== NULL_ENTITY;
            if (!open && this._wasOpen) this.closed(blueprints);
            this._wasOpen = open;
            const pending = blueprints.palette;
            if (pending === undefined || open) return browsed ? undefined : Unchanged;
            blueprints.palette = undefined;
            return pending.editor === blueprints.active && this.open(entity, picker, offset, pending, blueprints) ? undefined : Unchanged;
        });
    }

    private open(entity: Entity, picker: UiPicker, offset: UiOffset, pending: PendingBlueprintPalette, blueprints: EditorAppBlueprints): boolean {
        const canvas = blueprints.canvas();
        if (canvas === undefined) return false;
        this._browser.start(paletteChoices(graphPaletteOf(pending.editor), EVERY_ENTRY, pending.request.target), pending.request.target, picker);
        const at = canvas.view.toUi(pending.request.at);
        offset.x = at.x;
        offset.y = at.y;
        this._shown = pending;
        openUiPicker(this.world, entity);
        return true;
    }

    private choose(index: number, picker: UiPicker, blueprints: EditorAppBlueprints): boolean {
        const shown = this._shown, row = this._browser.rowAt(index);
        if (shown === undefined || row === undefined || shown.editor !== blueprints.active) return false;
        if (row.kind !== "leaf") {
            this._browser.open(row, picker);
            return true;
        }
        addPaletteNode(shown.editor, row.entry, shown.request.at, shown.request.target);
        return false;
    }

    private closed(blueprints: EditorAppBlueprints): void {
        this._shown = undefined;
        this._browser.stop();
        const focus = this.world.resources.getOrCreate(UiFocus), canvas = blueprints.placement.canvas;
        const lost = focus.focused === NULL_ENTITY || !this.entityManager.exists(focus.focused);
        if (lost && canvas !== NULL_ENTITY && blueprints.active !== undefined) focus.focus(canvas, focus.focusVisible);
    }
}
