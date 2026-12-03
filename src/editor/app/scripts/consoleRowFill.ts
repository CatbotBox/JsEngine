import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {NO_ROW_INDEX, UiListLookSystem, UiListRow, UiText, UiTreeRowSystem} from "@jsengine/engine/ui";
import {EditorAppConsole, EditorAppConsoleRowPart} from "./components";
import {EditorAppConsolePanel} from "./consolePanelState";
import {showConsoleLinePart} from "./consoleRowLook";
import {editorAppLookOf} from "./editorAppLook";

const INCLUDE_DISABLED = true;
const NEVER_FILLED = -1;
const PART_COMPONENTS = {read: {part: EditorAppConsoleRowPart, parent: Parent}, write: {text: UiText}};
const EVERY_PART = {includeDisabled: INCLUDE_DISABLED};
const ROW_COMPONENTS = {read: {row: UiListRow}};

export class EditorAppConsoleRowFillSystem extends System {
    private readonly _parts = this.createEntityQuery([EditorAppConsoleRowPart, Parent, UiText]);
    private readonly _rows = this.createEntityQuery([UiListRow]);
    private readonly _movedRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private _filledLinesVersion = NEVER_FILLED;
    private _filledPartCount = NEVER_FILLED;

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
        this.requireAnyForUpdate(this._parts);
    }

    onUpdate(): void {
        const panel = this.world.resources.getOrCreate(EditorAppConsolePanel);
        this._movedRows.filterLastUpdated = this.lastUpdateStamp;
        const rowsMoved = this._rows.stream(ROW_COMPONENTS, this._movedRows).hasAny();
        const partCount = this._parts.entityCountIncludingDisabled();
        if (!rowsMoved && panel.linesVersion === this._filledLinesVersion && partCount === this._filledPartCount) return;
        this._filledLinesVersion = panel.linesVersion;
        this._filledPartCount = partCount;
        const entityManager = this.entityManager;
        const lines = panel.lines;
        const look = editorAppLookOf(this.world);
        this._parts.stream(PART_COMPONENTS, EVERY_PART).consume(({part, parent, text}) => {
            const row = entityManager.exists(parent.entity) ? entityManager.getComponent<UiListRow>(parent.entity, UiListRow) : undefined;
            if (row === undefined || !entityManager.exists(row.list) || !entityManager.hasComponent(row.list, EditorAppConsole)) return Unchanged;
            const line = row.index === NO_ROW_INDEX ? undefined : lines[row.index];
            return showConsoleLinePart(text, part.part, line, look) ? undefined : Unchanged;
        });
    }
}
