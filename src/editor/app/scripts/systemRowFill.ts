import {System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {lineWidthUnits, treeRowAt, UiLayoutSystem, UiListLookSystem, UiListRow, UiOffset, UiSize, UiText, uiTextMetricsOf, UiTreeRowSystem} from "@jsengine/engine/ui";
import type {UiTextMetrics} from "@jsengine/engine/ui";
import type {EditorSystemNode} from "../../editorProtocol";
import {averageMsText, isRunningSystem, systemStateText} from "../../model/systemTree";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppLook} from "./editorAppLook";
import {EditorAppSystemRowState, EditorAppSystemRowTiming, EditorAppSystemTree} from "./systemsComponents";
import {EditorAppSystemsPanel} from "./systemsPanel";
import {systemsLookOf} from "./systemsLook";
import type {EditorAppSystemsLook} from "./systemsLook";

interface RowParts {
    state?: Entity;
    timing?: Entity;
}

interface WrittenForeground {
    readonly base: TextColor;
    readonly written: TextColor;
}

const INCLUDE_DISABLED = true;
const NO_TEXT = "";
const NO_COLUMNS = 0;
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
        this._states.stream(PART_COMPONENTS, EVERY_PART).forEach(({entity, parent}) => {
            const parts = rows.get(parent.entity) ?? {};
            parts.state = entity;
            rows.set(parent.entity, parts);
        });
        this._timings.stream(PART_COMPONENTS, EVERY_PART).forEach(({entity, parent}) => {
            const parts = rows.get(parent.entity) ?? {};
            parts.timing = entity;
            rows.set(parent.entity, parts);
        });
        const look = systemsLookOf(this.world), appLook = editorAppLookOf(this.world), metrics = uiTextMetricsOf(this.world);
        const source = this.world.resources.getOrCreate(EditorAppSystemsPanel).source;
        for (const [row, parts] of rows) this.fill(row, parts, this.nodeOfRow(row, source), look, appLook, metrics);
        for (const row of [...this._written.keys()]) if (!rows.has(row)) this._written.delete(row);
    }

    private nodeOfRow(row: Entity, source: EditorAppSystemsPanel["source"]): EditorSystemNode | undefined {
        const entityManager = this.entityManager;
        const listRow = entityManager.exists(row) ? entityManager.getComponent<UiListRow>(row, UiListRow) : undefined;
        if (listRow === undefined || !entityManager.exists(listRow.list) || !entityManager.hasComponent(listRow.list, EditorAppSystemTree)) return undefined;
        const shown = treeRowAt(this.world, listRow.list, listRow.index);
        return shown === undefined ? undefined : source.nodeOf(shown.key);
    }

    private fill(row: Entity, parts: RowParts, node: EditorSystemNode | undefined, look: EditorAppSystemsLook, appLook: EditorAppLook, metrics: UiTextMetrics): void {
        const entityManager = this.entityManager;
        const stateText = node === undefined ? NO_TEXT : systemStateText(node);
        const timingText = node === undefined ? NO_TEXT : averageMsText(node.averageMs);
        const timingWidth = Math.max(look.timingColumnWidthOrNone ?? NO_COLUMNS, lineWidthUnits(timingText, metrics));
        const stateWidth = lineWidthUnits(stateText, metrics);
        const {state: stateEntity, timing: timingEntity} = parts;
        const timing = timingEntity === undefined ? undefined : entityManager.getComponent<UiText>(timingEntity, UiText);
        if (timingEntity !== undefined && timing !== undefined) {
            setText(timing, timingText);
            if (timing.foreground !== appLook.note) timing.foreground = appLook.note;
            this.showWidth(timingEntity, timingWidth);
        }
        const state = stateEntity === undefined ? undefined : entityManager.getComponent<UiText>(stateEntity, UiText);
        if (stateEntity !== undefined && state !== undefined) {
            setText(state, stateText);
            if (state.foreground !== appLook.note) state.foreground = appLook.note;
            const offset = entityManager.getComponent<UiOffset>(stateEntity, UiOffset);
            const x = -(timingWidth + look.rowTrailingGap);
            if (offset !== undefined && offset.x !== x) offset.x = x;
        }
        const label = entityManager.getComponent<UiText>(row, UiText);
        if (label === undefined) return;
        const trailing = node === undefined ? NO_COLUMNS : stateWidth + timingWidth + look.rowTrailingGap + look.rowTrailingGap;
        if (label.trailingColumns !== trailing) label.trailingColumns = trailing;
        this.showForeground(row, label, node === undefined ? undefined : overrideColor(node, look, appLook));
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
