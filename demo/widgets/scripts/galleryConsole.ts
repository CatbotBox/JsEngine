import {Unchanged} from "@jsengine/engine/core";
import {GallerySystem} from "./gallerySystem";
import {MS_PER_SECOND, SECONDS_PER_MINUTE} from "@jsengine/engine/math";
import {NO_ROW_INDEX, UiListRow, UiText} from "@jsengine/engine/ui";
import {GalleryConsole} from "./components";

const LEVELS: readonly string[] = ["info ", "debug", "info ", "warn ", "info ", "error"];
const MESSAGES: readonly string[] = [
    "scene loaded: gallery.scene.json",
    "row pool resized",
    "tree rebuilt from source",
    "theme asset missing, using built-in colours",
    "menu bar ready",
    "drop rejected: a node cannot move into its own subtree",
];
const MS_PER_LINE = 250;
const TIME_DIGITS = 2;
const MILLISECOND_DIGITS = 3;
const NUMBER_PADDING = "0";
const ROW_COMPONENTS = {read: {row: UiListRow}, write: {text: UiText}};
const FILLED_TEXT = [UiText];

function padded(value: number, digits: number): string {
    return String(value).padStart(digits, NUMBER_PADDING);
}

export function galleryConsoleLine(index: number): string {
    const elapsedMs = index * MS_PER_LINE;
    const seconds = Math.floor(elapsedMs / MS_PER_SECOND);
    const time = `${padded(Math.floor(seconds / SECONDS_PER_MINUTE), TIME_DIGITS)}:${padded(seconds % SECONDS_PER_MINUTE, TIME_DIGITS)}.${padded(elapsedMs % MS_PER_SECOND, MILLISECOND_DIGITS)}`;
    return `${time} [${LEVELS[index % LEVELS.length]}] ${MESSAGES[index % MESSAGES.length]}`;
}

export class GalleryConsoleSystem extends GallerySystem {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _changedRows = {filterLastUpdated: 0, filterBlackList: FILLED_TEXT};

    protected onCreate(): void {
        this.requireAnyForUpdate(this._rows);
    }

    onUpdate(): void {
        const entityManager = this.entityManager;
        this._changedRows.filterLastUpdated = this.lastUpdateStamp;
        this._rows.stream(ROW_COMPONENTS, this._changedRows).consume(({row, text}) => {
            if (row.index === NO_ROW_INDEX || !entityManager.exists(row.list) || !entityManager.hasComponent(row.list, GalleryConsole)) return Unchanged;
            const line = galleryConsoleLine(row.index);
            if (text.text === line) return Unchanged;
            text.text = line;
            return undefined;
        });
    }
}
