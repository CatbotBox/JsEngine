import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup, TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {NO_ROW_INDEX, UiListLookSystem, UiListRow, UiText, UiTreeRowSystem} from "@jsengine/engine/ui";
import type {UndoHistoryRow} from "../../model/undoHistoryRows";
import {NOTE_COLOR} from "./dialogTree";
import {EditorAppHistory, EditorAppHistoryRowLabel} from "./historyComponents";
import {EditorAppHistoryPanel} from "./historyPanel";

const INCLUDE_DISABLED = true;
const NEVER_FILLED = -1;
const NO_LABEL = "";
const LABEL_COMPONENTS = {read: {label: EditorAppHistoryRowLabel, parent: Parent}, write: {text: UiText}};
const EVERY_LABEL = {includeDisabled: INCLUDE_DISABLED};
const ROW_COMPONENTS = {read: {row: UiListRow}};

function colorOf(row: UndoHistoryRow | undefined): TextColor {
    return row?.state === "undone" ? NOTE_COLOR : TextColor.DEFAULT;
}

export class EditorAppHistoryRowFillSystem extends System {
    private readonly _labels = this.createEntityQuery([EditorAppHistoryRowLabel, Parent, UiText]);
    private readonly _rows = this.createEntityQuery([UiListRow]);
    private readonly _movedRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private _filledVersion = NEVER_FILLED;
    private _filledLabelCount = NEVER_FILLED;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTreeRowSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiListLookSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._labels);
    }

    onUpdate(): void {
        const panel = this.world.resources.getOrCreate(EditorAppHistoryPanel);
        this._movedRows.filterLastUpdated = this.lastUpdateStamp;
        const rowsMoved = this._rows.stream(ROW_COMPONENTS, this._movedRows).hasAny();
        const labelCount = this._labels.entityCountIncludingDisabled();
        if (!rowsMoved && panel.rowsVersion === this._filledVersion && labelCount === this._filledLabelCount) return;
        this._filledVersion = panel.rowsVersion;
        this._filledLabelCount = labelCount;
        const entityManager = this.entityManager;
        this._labels.stream(LABEL_COMPONENTS, EVERY_LABEL).consume(({parent, text}) => {
            const row = entityManager.exists(parent.entity) ? entityManager.getComponent<UiListRow>(parent.entity, UiListRow) : undefined;
            if (row === undefined || !entityManager.exists(row.list) || !entityManager.hasComponent(row.list, EditorAppHistory)) return Unchanged;
            const shown = row.index === NO_ROW_INDEX ? undefined : panel.rows[row.index];
            const label = shown?.label ?? NO_LABEL, foreground = colorOf(shown);
            if (text.text === label && text.foreground === foreground) return Unchanged;
            text.text = label;
            text.foreground = foreground;
            return undefined;
        });
    }
}
