import {System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {NO_ROW_INDEX, UiListLookSystem, UiListRow, UiText, UiTreeRowSystem} from "@jsengine/engine/ui";
import {boxPaintOf, UI_HAIRLINE_EDGES, UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import type {UiHairlineEdges} from "@jsengine/engine/ui/boxPaint";
import {EditorAppConsole, EditorAppConsoleRowPart} from "./components";
import {EditorAppConsolePanel} from "./consolePanelState";
import type {ConsoleListLine} from "./consoleLines";
import {showConsoleLinePart} from "./consoleRowLook";
import {editorAppLookOf} from "./editorAppLook";

const INCLUDE_DISABLED = true;
const NEVER_FILLED = -1;
const PART_COMPONENTS = {read: {part: EditorAppConsoleRowPart, parent: Parent}, write: {text: UiText}};
const EVERY_PART = {includeDisabled: INCLUDE_DISABLED};
const ROW_COMPONENTS = {read: {row: UiListRow}};
const EVERY_ROW = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

interface ShownRow {
    readonly entity: Entity;
    readonly index: number;
}

export function endsConsoleEntry(lines: readonly ConsoleListLine[], index: number): boolean {
    const line = lines[index];
    return line !== undefined && lines[index + 1]?.row !== line.row;
}

export class EditorAppConsoleRowFillSystem extends System {
    private readonly _parts = this.createEntityQuery([EditorAppConsoleRowPart, Parent, UiText]);
    private readonly _rows = this.createEntityQuery([UiListRow]);
    private readonly _movedRows = {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: 0};
    private _filledLinesVersion = NEVER_FILLED;
    private _filledPartCount = NEVER_FILLED;
    private readonly _consoleRows: ShownRow[] = [];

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
        if (look.consoleDividerOrNone !== undefined) this.divideEntries(lines, look.consoleDividerOrNone);
    }

    private divideEntries(lines: readonly ConsoleListLine[], color: TextColor): void {
        const entityManager = this.entityManager, rows = this._consoleRows;
        rows.length = 0;
        this._rows.stream(ROW_COMPONENTS, EVERY_ROW).consume(({entity, row}) => {
            if (entityManager.exists(row.list) && entityManager.hasComponent(row.list, EditorAppConsole)) rows.push({entity, index: row.index});
        });
        for (const {entity, index} of rows) {
            const edges: UiHairlineEdges = endsConsoleEntry(lines, index) ? UI_HAIRLINE_EDGES.bottom : UI_HAIRLINE_EDGES.none;
            const paint = entityManager.getComponent<UiBoxPaint>(entity, UiBoxPaint);
            if (paint === undefined) entityManager.addComponent(entity, boxPaintOf({hairlineEdges: edges, hairlineColor: color}));
            else if (paint.hairlineEdges !== edges) paint.hairlineEdges = edges;
        }
    }
}
