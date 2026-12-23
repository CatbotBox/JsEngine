import type {Entity, World} from "@jsengine/engine/core";
import {NO_TAB_STOP, TREE_ORDER_TAB_INDEX, UiBox, UiFocusable, UiInteractable, UiLayout, UiSize, UiText} from "@jsengine/engine/ui";
import {Ink} from "../look/ink";
import type {ReaderMetrics} from "../look/readerMetrics";
import {buttonColumnsOf} from "../look/textWidth";
import type {TextWidth} from "../look/textWidth";
import {fixedSize} from "../look/uiNodes";
import type {ButtonNodes, UiNodes} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import {setShown} from "../shell/shellSize";
import {StageAction, StageButton} from "./components";
import type {WorldRow, WorldRowKind} from "./worldRows";

const TITLE = "In this world";
const EXAMPLE = "The example";
const PAGE = "This page";
const PREVIOUS = "Previous";
const NEXT = "Next";
const OPEN = "Open";
const CLOSE = "Close";
const COUNT_COLUMNS = 9;
const STEP_TEXT_COLUMNS = 11;
const FIELD_LABEL_PART = 0.44;
const SWATCH_COLUMNS = 1.6;
const SWATCH_ROWS = 0.7;
const SWATCH_GAP_COLUMNS = 0.6;
const LEFT_COLUMNS: Readonly<Record<WorldRowKind, number>> = {group: 0, steps: 1, component: 1, field: 2, note: 1};
const LABEL_INK: Readonly<Record<WorldRowKind, string>> = {group: "text", steps: "quiet", component: "strong", field: "quiet", note: "quiet"};
const CHOSEN_INK = "accent";

interface RowNodes {
    readonly entity: Entity;
    readonly label: Entity;
    readonly swatch: Entity;
    readonly value: Entity;
    steps: Entity | undefined;
}

export interface WorldListPlan {
    readonly world: World;
    readonly nodes: UiNodes;
    readonly metrics: ReaderMetrics;
    readonly widthOf: TextWidth;
    readonly place: Entity;
    readonly columns: number;
    readonly buttonRows: number;
    readonly canFold: boolean;
}

export class WorldListNodes {
    private readonly _rows: RowNodes[] = [];
    private readonly _fold: ButtonNodes;
    private readonly _switch: Entity;
    private readonly _example: ButtonNodes;
    private readonly _page: ButtonNodes;
    private readonly _list: Entity;

    public constructor(private readonly plan: WorldListPlan) {
        const {nodes, place, columns, metrics, buttonRows, canFold} = plan, buttonColumns = (text: string): number => buttonColumnsOf(plan.widthOf, metrics, text);
        const head = nodes.create("list head", place, [Object.assign(new UiLayout(), {direction: "row", align: "center", justify: "spaceBetween"}), fixedSize(columns, buttonRows)]);
        nodes.name(nodes.label(head, TITLE, buttonColumns(TITLE), "strong"), "list title");
        this._fold = nodes.button(head, OPEN, {columns: buttonColumns(CLOSE), rows: buttonRows}, [StageButton.of(StageAction.FoldList)]);
        this._switch = nodes.create("list switch", canFold ? place : head, [Object.assign(new UiLayout(), {direction: "row", gap: metrics.buttonGapColumns, paddingTop: canFold ? metrics.itemGapRows : 0}), new UiSize()]);
        this._example = nodes.button(this._switch, EXAMPLE, {columns: buttonColumns(EXAMPLE), rows: buttonRows}, [StageButton.of(StageAction.ShowExampleWorld)]);
        this._page = nodes.button(this._switch, PAGE, {columns: buttonColumns(PAGE), rows: buttonRows}, [StageButton.of(StageAction.ShowPageWorld)]);
        this._list = nodes.name(nodes.column(place, columns, {paddingTop: metrics.itemGapRows, paddingBottom: metrics.blockGapRows}), "list rows");
    }

    public show(isOpen: boolean, showsPage: boolean): void {
        const {world, canFold} = this.plan;
        setShown(world, this._fold.entity, canFold);
        writeInto(world, this._fold.label, UiText, {text: isOpen ? CLOSE : OPEN});
        setShown(world, this._switch, isOpen);
        setShown(world, this._list, isOpen);
        this.mark(this._example, !showsPage);
        this.mark(this._page, showsPage);
    }

    public showRows(rows: readonly WorldRow[]): void {
        rows.forEach((row, index) => this.showRow(this._rows[index] ??= this.createRow(), row));
        for (let index = 0; index < this._rows.length; index++) setShown(this.plan.world, this._rows[index].entity, index < rows.length);
    }

    public rowAt(index: number): Entity | undefined {
        return this._rows[index]?.entity;
    }

    private mark({entity, label}: ButtonNodes, isChosen: boolean): void {
        writeInto(this.plan.world, entity, Ink, {fill: isChosen ? "line" : "raised"});
        writeInto(this.plan.world, label, Ink, {text: isChosen ? "strong" : "link"});
    }

    private createRow(): RowNodes {
        const {nodes, columns, metrics} = this.plan;
        const entity = nodes.create("list row", this._list, [
            Object.assign(new UiLayout(), {direction: "row", align: "center"}), Object.assign(new UiBox(), {cornerRadius: metrics.cornerRadius}), new Ink(),
            new UiInteractable(), new UiFocusable(), new StageButton(), fixedSize(columns, metrics.listRowRows),
        ]);
        const label = nodes.name(nodes.label(entity, "", columns, "text"), "list row name");
        const swatch = nodes.create("list row colour", entity, [Object.assign(new UiBox(), {cornerRadius: metrics.cornerRadius}), fixedSize(SWATCH_COLUMNS, Math.min(SWATCH_ROWS, metrics.listRowRows))]);
        return {entity, label, swatch, value: nodes.name(nodes.label(entity, "", columns, "text"), "list row value"), steps: undefined};
    }

    private showRow(nodes: RowNodes, {kind, label, value, isChosen, colour, action, subject = ""}: WorldRow): void {
        const {world, columns} = this.plan, left = LEFT_COLUMNS[kind], inner = columns - left;
        writeInto(world, nodes.entity, UiLayout, {paddingLeft: left});
        writeInto(world, nodes.entity, UiInteractable, {disabled: action === undefined});
        writeInto(world, nodes.entity, UiFocusable, {tabIndex: action === undefined ? NO_TAB_STOP : TREE_ORDER_TAB_INDEX});
        writeInto(world, nodes.entity, Ink, {activeFill: action === undefined ? "" : "hovered"});
        writeInto(world, nodes.entity, StageButton, {action: action ?? StageAction.ChooseGroup, subject});
        const labelColumns = kind === "note" ? inner : kind === "field" ? inner * FIELD_LABEL_PART : inner - COUNT_COLUMNS;
        const swatchColumns = colour === undefined ? 0 : SWATCH_COLUMNS + SWATCH_GAP_COLUMNS;
        writeInto(world, nodes.label, UiText, {text: label});
        writeInto(world, nodes.label, UiSize, {width: kind === "steps" ? Math.min(labelColumns, STEP_TEXT_COLUMNS) : labelColumns});
        writeInto(world, nodes.label, Ink, {text: isChosen ? CHOSEN_INK : LABEL_INK[kind]});
        setShown(world, nodes.swatch, colour !== undefined);
        if (colour !== undefined) writeInto(world, nodes.swatch, UiBox, {background: colour});
        setShown(world, nodes.value, kind !== "note" && kind !== "steps");
        writeInto(world, nodes.value, UiText, {text: value, alignX: kind === "field" ? "start" : "end"});
        writeInto(world, nodes.value, UiSize, {width: Math.max(1, inner - labelColumns - swatchColumns)});
        writeInto(world, nodes.value, Ink, {text: kind === "field" ? "text" : "quiet"});
        this.showSteps(nodes, kind === "steps");
    }

    private showSteps(nodes: RowNodes, isShown: boolean): void {
        const {world, nodes: create, metrics, widthOf} = this.plan;
        if (isShown && nodes.steps === undefined) {
            nodes.steps = create.create("list steps", nodes.entity, [Object.assign(new UiLayout(), {direction: "row", gap: metrics.buttonGapColumns}), new UiSize()]);
            const size = {columns: buttonColumnsOf(widthOf, metrics, PREVIOUS), rows: metrics.listRowRows};
            create.button(nodes.steps, PREVIOUS, size, [StageButton.of(StageAction.PreviousEntity)]);
            create.button(nodes.steps, NEXT, size, [StageButton.of(StageAction.NextEntity)]);
        }
        if (nodes.steps !== undefined) setShown(world, nodes.steps, isShown);
    }
}
