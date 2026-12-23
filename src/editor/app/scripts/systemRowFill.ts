import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {lineWidthUnits, treeRowAt, UiLayoutSystem, UiListLookSystem, UiListRow, UiOffset, UiSize, UiText, uiTextMetricsOf, UiTooltip, UiTreeRowSystem} from "@jsengine/engine/ui";
import type {UiTextMetrics} from "@jsengine/engine/ui";
import type {EditorSystemNode} from "../../editorProtocol";
import {averageMsText, isRunningSystem, systemStateText, unorderedWarningText} from "../../model/systemTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppSystemRowState, EditorAppSystemRowTiming, EditorAppSystemRowWarning, EditorAppSystemTree} from "./systemsComponents";
import {EditorAppSystemsPanel} from "./systemsPanel";
import {systemsLookOf} from "./systemsLook";
import type {EditorAppSystemsLook} from "./systemsLook";

type RowPart = "warning" | "state" | "timing";

type RowParts = Partial<Record<RowPart, Entity>>;

interface WrittenForeground {
    readonly base: TextColor;
    readonly written: TextColor;
}

export const UNORDERED_MARKER_TEXT = "!";

const INCLUDE_DISABLED = true;
const NO_TEXT = "";
const NO_COLUMNS = 0;
const AT_THE_EDGE = 0;
const PART_COMPONENTS = {read: {parent: Parent}};
const EVERY_PART = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

function setText(text: UiText, wanted: string): void {
    if (text.text !== wanted) text.text = wanted;
}

function overrideColor(node: EditorSystemNode, look: EditorAppSystemsLook, appLook: EditorAppLook): TextColor | undefined {
    if (node.rerunOf !== undefined) return look.rerunColor;
    return isRunningSystem(node) ? undefined : appLook.note;
}

export class EditorAppSystemRowFillSystem extends System {
    private readonly _warnings = this.createEntityQuery([EditorAppSystemRowWarning, Parent, UiText]);
    private readonly _states = this.createEntityQuery([EditorAppSystemRowState, Parent, UiText]);
    private readonly _timings = this.createEntityQuery([EditorAppSystemRowTiming, Parent, UiText]);
    private readonly _rows = new Map<Entity, RowParts>();
    private readonly _written = new Map<Entity, WrittenForeground>();

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTreeRowSystem, UiListLookSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._states);
    }

    onUpdate(): void {
        const rows = this._rows;
        rows.clear();
        this._warnings.stream(PART_COMPONENTS, EVERY_PART).forEach(({entity, parent}) => this.addPart(parent.entity, "warning", entity));
        this._states.stream(PART_COMPONENTS, EVERY_PART).forEach(({entity, parent}) => this.addPart(parent.entity, "state", entity));
        this._timings.stream(PART_COMPONENTS, EVERY_PART).forEach(({entity, parent}) => this.addPart(parent.entity, "timing", entity));
        const look = systemsLookOf(this.world), appLook = editorAppLookOf(this.world), metrics = uiTextMetricsOf(this.world);
        const source = this.world.resources.getOrCreate(EditorAppSystemsPanel).source;
        for (const [row, parts] of rows) this.fill(row, parts, this.nodeOfRow(row, source), look, appLook, metrics);
        for (const row of [...this._written.keys()]) if (!rows.has(row)) this._written.delete(row);
    }

    private addPart(row: Entity, part: RowPart, entity: Entity): void {
        const parts = this._rows.get(row) ?? {};
        parts[part] = entity;
        this._rows.set(row, parts);
    }

    private nodeOfRow(row: Entity, source: EditorAppSystemsPanel["source"]): EditorSystemNode | undefined {
        const entityManager = this.entityManager;
        const listRow = entityManager.exists(row) ? entityManager.getComponent<UiListRow>(row, UiListRow) : undefined;
        if (listRow === undefined || !entityManager.exists(listRow.list) || !entityManager.hasComponent(listRow.list, EditorAppSystemTree)) return undefined;
        const shown = treeRowAt(this.world, listRow.list, listRow.index);
        return shown === undefined ? undefined : source.nodeOf(shown.key);
    }

    private fill(row: Entity, parts: RowParts, node: EditorSystemNode | undefined, look: EditorAppSystemsLook, appLook: EditorAppLook, metrics: UiTextMetrics): void {
        const entityManager = this.entityManager, gap = look.rowTrailingGap;
        const warning = node === undefined ? undefined : unorderedWarningText(node);
        const warningText = warning === undefined ? NO_TEXT : UNORDERED_MARKER_TEXT;
        const stateText = node === undefined ? NO_TEXT : systemStateText(node);
        const timingText = node === undefined ? NO_TEXT : averageMsText(node.averageMs);
        const timingWidth = Math.max(look.timingColumnWidthOrNone ?? NO_COLUMNS, lineWidthUnits(timingText, metrics));
        const stateEdge = timingWidth + gap, warningEdge = stateEdge + lineWidthUnits(stateText, metrics) + gap;
        this.showPart(parts.timing, timingText, appLook.note, AT_THE_EDGE);
        if (parts.timing !== undefined) this.showWidth(parts.timing, timingWidth);
        this.showPart(parts.state, stateText, appLook.note, stateEdge);
        this.showPart(parts.warning, warningText, appLook.warning, warningEdge);
        const tooltip = entityManager.getComponent<UiTooltip>(row, UiTooltip), tooltipText = warning ?? NO_TEXT;
        if (tooltip !== undefined && tooltip.text !== tooltipText) tooltip.text = tooltipText;
        const label = entityManager.getComponent<UiText>(row, UiText);
        if (label === undefined) return;
        const warningWidth = warning === undefined ? NO_COLUMNS : lineWidthUnits(warningText, metrics) + gap;
        const trailing = node === undefined ? NO_COLUMNS : warningEdge + warningWidth;
        if (label.trailingColumns !== trailing) label.trailingColumns = trailing;
        this.showForeground(row, label, node === undefined ? undefined : overrideColor(node, look, appLook));
    }

    private showPart(entityOrNone: Entity | undefined, text: string, color: TextColor, fromTheEdge: number): void {
        if (entityOrNone === undefined) return;
        const shown = this.entityManager.getComponent<UiText>(entityOrNone, UiText), offset = this.entityManager.getComponent<UiOffset>(entityOrNone, UiOffset);
        if (shown !== undefined) {
            setText(shown, text);
            if (shown.foreground !== color) shown.foreground = color;
        }
        if (offset !== undefined && offset.x !== -fromTheEdge) offset.x = -fromTheEdge;
    }

    private showWidth(entity: Entity, width: number): void {
        const size = this.entityManager.getComponent<UiSize>(entity, UiSize);
        if (size === undefined || (size.widthMode === "fixed" && size.width === width)) return;
        size.widthMode = "fixed";
        size.width = width;
    }

    private showForeground(row: Entity, label: UiText, overrideOrNone: TextColor | undefined): void {
        const written = this._written.get(row);
        const base = written !== undefined && label.foreground === written.written ? written.base : label.foreground;
        const wanted = overrideOrNone ?? base;
        if (label.foreground !== wanted) label.foreground = wanted;
        this._written.set(row, {base, written: wanted});
    }
}
