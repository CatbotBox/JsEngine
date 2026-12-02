import {commandBufferOf, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Parent} from "@jsengine/engine/translation";
import {maxScrollOffset, UiRect, UiScroll, UiText} from "@jsengine/engine/ui";
import type {UiTextWrap} from "@jsengine/engine/ui";
import type {ConsoleEntry} from "../../model/consoleLog";
import {EditorAppConsole, EditorAppConsoleRow} from "./components";
import {showConsoleEntry} from "./consoleRowLook";
import {EditorAppProject} from "./editorAppProject";

export const MAX_SHOWN_CONSOLE_ROWS = 200;

const NO_ENTRY_ID = 0;
const ROW_WRAP: UiTextWrap = "word";
const ROW_NAME_PREFIX = "consoleRow";
const FOLLOW_TOLERANCE_UNITS = 0.5;
const INCLUDE_DISABLED = true;
const EVERY_CONSOLE = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const EVERY_ROW = {includeDisabled: INCLUDE_DISABLED};
const SHOWN_CONSOLE = {includeEntity: true as const};
const CONSOLE_COMPONENTS = {read: {console: EditorAppConsole}};
const ROW_COMPONENTS = {read: {row: EditorAppConsoleRow}, write: {text: UiText}};
const SCROLL_COMPONENTS = {read: {rect: UiRect}, write: {scroll: UiScroll}};

function rowComponents(consoleEntity: Entity, index: number, entry: ConsoleEntry): [Parent, EditorAppConsoleRow, UiText] {
    const text = Object.assign(new UiText(), {wrap: ROW_WRAP});
    showConsoleEntry(text, entry);
    return [new Parent(consoleEntity), Object.assign(new EditorAppConsoleRow(), {index}), text];
}

export class EditorAppConsoleSystem extends System {
    private readonly _consoles = this.createEntityQuery([EditorAppConsole, UiScroll, UiRect]);
    private readonly _rows = this.createEntityQuery([EditorAppConsoleRow, UiText]);
    private readonly _rowCounts = new Map<Entity, number>();
    private readonly _followedMaxScroll = new Map<Entity, number>();
    private _shownLastId = NO_ENTRY_ID;
    private _shownCount = 0;

    protected onCreate(): void {
        this.requireAnyForUpdate(this._consoles);
    }

    onUpdate(): void {
        const entries = this.world.resources.getOrCreate(EditorAppProject).console.log.entries;
        this.followNewestRows();
        const lastId = entries.length === 0 ? NO_ENTRY_ID : entries[entries.length - 1].id;
        if (lastId === this._shownLastId && entries.length === this._shownCount) return;
        this._shownLastId = lastId;
        this._shownCount = entries.length;
        const shown = Math.min(entries.length, MAX_SHOWN_CONSOLE_ROWS);
        const first = entries.length - shown;
        this.addMissingRows(entries, first, shown);
        this._rows.stream(ROW_COMPONENTS, EVERY_ROW).consume(({row, text}) => showConsoleEntry(text, row.index < shown ? entries[first + row.index] : undefined) ? undefined : Unchanged);
    }

    private addMissingRows(entries: readonly ConsoleEntry[], first: number, shown: number): void {
        const buffer = commandBufferOf(this.world);
        this._consoles.stream(CONSOLE_COMPONENTS, EVERY_CONSOLE).consume(({entity}) => {
            const created = this._rowCounts.get(entity) ?? 0;
            for (let index = created; index < shown; index++) buffer.createEntity(`${ROW_NAME_PREFIX}${index}`, rowComponents(entity, index, entries[first + index]));
            this._rowCounts.set(entity, Math.max(created, shown));
        });
    }

    private followNewestRows(): void {
        this._consoles.stream(SCROLL_COMPONENTS, SHOWN_CONSOLE).consume(({entity, rect, scroll}) => {
            const maxScroll = maxScrollOffset(scroll.contentHeight, rect.height);
            const following = scroll.scrollY >= (this._followedMaxScroll.get(entity) ?? 0) - FOLLOW_TOLERANCE_UNITS;
            this._followedMaxScroll.set(entity, maxScroll);
            if (!following || scroll.scrollY === maxScroll) return Unchanged;
            scroll.scrollY = maxScroll;
            return undefined;
        });
    }
}
