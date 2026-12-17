import {NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {openUiPicker, pickerItem, UiEvents, UiFocus, UiOffset, UiPicker, UiPickerState} from "@jsengine/engine/ui";
import {addPaletteNode, graphPaletteOf, paletteChoices} from "../../model/blueprints";
import type {BlueprintPaletteEntry} from "../../model/blueprints";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintPalette} from "./blueprintComponents";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import type {EditorAppBlueprints, PendingBlueprintPalette} from "./editorAppBlueprints";
import {EditorAppProject} from "./editorAppProject";

const PICKER_COMPONENTS = {read: {state: UiPickerState}, write: {picker: UiPicker, offset: UiOffset}};
const WITH_ENTITY = {includeEntity: true as const};
const NO_ENTRIES: readonly BlueprintPaletteEntry[] = [];
const EVERY_ENTRY = "";

export class EditorAppBlueprintPaletteSystem extends System {
    private readonly _pickers = this.createEntityQuery([EditorAppBlueprintPalette, UiPicker, UiPickerState, UiOffset]);
    private _shown: PendingBlueprintPalette | undefined;
    private _entries: readonly BlueprintPaletteEntry[] = NO_ENTRIES;
    private _wasOpen = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintViewSystem, EditorAppBlueprintInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._pickers);
    }

    onUpdate(): void {
        const blueprints = this.world.resources.getOrCreate(EditorAppProject).blueprints;
        const events = this.world.resources.tryGet(UiEvents);
        this._pickers.stream(PICKER_COMPONENTS, WITH_ENTITY).consume(({entity, state, picker, offset}) => {
            for (const submit of events?.of("submit") ?? []) {
                if (submit.target === entity) this.choose(submit.index, blueprints);
            }
            const open = state.popup !== NULL_ENTITY;
            if (!open && this._wasOpen) this.closed(blueprints);
            this._wasOpen = open;
            const pending = blueprints.palette;
            if (pending === undefined || open) return Unchanged;
            blueprints.palette = undefined;
            return pending.editor === blueprints.active && this.open(entity, picker, offset, pending, blueprints) ? undefined : Unchanged;
        });
    }

    private open(entity: Entity, picker: UiPicker, offset: UiOffset, pending: PendingBlueprintPalette, blueprints: EditorAppBlueprints): boolean {
        const canvas = blueprints.canvas();
        if (canvas === undefined) return false;
        this._entries = paletteChoices(graphPaletteOf(pending.editor), EVERY_ENTRY, pending.request.target);
        picker.items = this._entries.map(entry => pickerItem(entry.title, entry.category));
        const at = canvas.view.toUi(pending.request.at);
        offset.x = at.x;
        offset.y = at.y;
        this._shown = pending;
        openUiPicker(this.world, entity);
        return true;
    }

    private choose(index: number, blueprints: EditorAppBlueprints): void {
        const shown = this._shown, entry = this._entries[index];
        if (shown === undefined || entry === undefined || shown.editor !== blueprints.active) return;
        addPaletteNode(shown.editor, entry, shown.request.at, shown.request.target);
    }

    private closed(blueprints: EditorAppBlueprints): void {
        this._shown = undefined;
        this._entries = NO_ENTRIES;
        const focus = this.world.resources.getOrCreate(UiFocus), canvas = blueprints.placement.canvas;
        const lost = focus.focused === NULL_ENTITY || !this.entityManager.exists(focus.focused);
        if (lost && canvas !== NULL_ENTITY && blueprints.active !== undefined) focus.focus(canvas, focus.focusVisible);
    }
}
