import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import type {KeyDownEvent} from "@jsengine/engine/input";
import {pickerOfSearch, popupContaining, searchNeedle, UiListSelection, UiPicker, UiPickerList, UiPickerState, UiTextField} from "@jsengine/engine/ui";
import type {UiKeyHandler} from "@jsengine/engine/ui";
import {EditorAppBlueprintPalette} from "./blueprintComponents";
import type {BlueprintPaletteBrowser} from "./blueprintPaletteBrowser";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_QUERY = "";
const NO_ITEM = -1;
const UP_KEYS: ReadonlySet<Key> = new Set([Key.Backspace, Key.Left]);

export class EditorAppBlueprintPaletteKeys implements UiKeyHandler {
    public constructor(private readonly world: World, private readonly browser: BlueprintPaletteBrowser) {
    }

    public ownerOf(focused: Entity): Entity {
        return this.paletteOf(focused) === NULL_ENTITY ? NULL_ENTITY : popupContaining(this.world, focused);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.alt || event.shift || event.meta) return NOT_CONSUMED;
        const palette = this.paletteOf(focused);
        const entityManager = this.world.entityManager;
        if (palette === NULL_ENTITY || searchNeedle(entityManager.getComponent<UiTextField>(focused, UiTextField)?.text ?? NO_QUERY) !== NO_QUERY) return NOT_CONSUMED;
        const picker = entityManager.getComponent<UiPicker>(palette, UiPicker)!;
        if (UP_KEYS.has(event.key)) return this.browser.up(picker) ? CONSUMED : NOT_CONSUMED;
        if (event.key !== Key.Right) return NOT_CONSUMED;
        const row = this.browser.rowAt(this.highlightedItem(palette));
        if (row === undefined || row.kind !== "group") return NOT_CONSUMED;
        this.browser.open(row, picker);
        return CONSUMED;
    }

    private paletteOf(focused: Entity): Entity {
        const picker = pickerOfSearch(this.world, focused);
        return picker !== NULL_ENTITY && this.world.entityManager.hasComponent(picker, EditorAppBlueprintPalette) ? picker : NULL_ENTITY;
    }

    private highlightedItem(palette: Entity): number {
        const entityManager = this.world.entityManager;
        const list = entityManager.getComponent<UiPickerState>(palette, UiPickerState)!.list;
        const cursor = entityManager.getComponent<UiListSelection>(list, UiListSelection)?.cursor;
        const filtered = entityManager.getComponent<UiPickerList>(list, UiPickerList)?.filtered;
        return cursor === undefined || filtered === undefined ? NO_ITEM : filtered[cursor] ?? NO_ITEM;
    }
}
