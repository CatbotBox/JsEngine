import {Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {UiListRow, UiText} from "@jsengine/engine/ui";
import {boxPaintOf, UI_HAIRLINE_EDGES, UiBoxPaint} from "@jsengine/engine/ui/boxPaint";
import type {UiHairlineEdges} from "@jsengine/engine/ui/boxPaint";
import {EditorAppConsole, EditorAppConsoleRowPart} from "./components";
import {EditorAppConsolePanel} from "./consolePanelState";
import type {ConsoleListLine} from "./consoleLines";
import {showConsoleLinePart} from "./consoleRowLook";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppListRowSystem} from "./listRowSystem";

const INCLUDE_DISABLED = true;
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

export class EditorAppConsoleRowFillSystem extends EditorAppListRowSystem {
    private readonly _parts = this.createEntityQuery([EditorAppConsoleRowPart, Parent, UiText]);
    private readonly _consoleRows: ShownRow[] = [];

    protected onCreate(): void {
        this.requireAnyForUpdate(this._parts);
    }

    onUpdate(): void {
        const panel = this.world.resources.getOrCreate(EditorAppConsolePanel);
        if (!this.beginFillIfNeeded(this._parts.entityCountIncludingDisabled(), panel.linesVersion)) return;
        const lines = panel.lines;
        const look = editorAppLookOf(this.world);
        this._parts.stream(PART_COMPONENTS, EVERY_PART).consume(({part, parent, text}) => {
            const index = this.rowIndexIn(EditorAppConsole, parent.entity);
            return index === undefined ? Unchanged : showConsoleLinePart(text, part.part, lines[index], look);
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
