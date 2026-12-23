import type {Component, Entity} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {UiBox, UiFocusable, UiInteractable, UiLayout, UiOffset, UiText} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {Ink} from "../look/ink";
import {CORNER_PX, HAIRLINE_PX} from "../look/readerMetrics";
import {maskCorners} from "../look/roundedLines";
import {buttonColumnsOf} from "../look/textWidth";
import type {FontWidths} from "../look/textWidth";
import {AT_START, filledBox, fixedSize, neverHit} from "../look/uiNodes";
import type {ButtonNodes, NodePlace, NodeSize, UiNodes} from "../look/uiNodes";
import {HoldsSideways} from "../page/holdsSideways";
import type {ExampleDrawing} from "../text/exampleMarker";
import type {DocsPalette} from "../../generated/config";
import {WorldAction, WorldButton, WorldDivider, WorldSurface} from "./components";

export interface WorldPlacePlan {
    readonly world: number;
    readonly size: NodeSize;
    readonly alt: string;
    readonly drawings: readonly ExampleDrawing[];
    readonly isByTouch: boolean;
    readonly isWholeObject: boolean;
}

export interface DividerNodes {
    readonly entity: Entity;
    readonly line: Entity;
    readonly columns: number;
    readonly lineColumns: number;
}

export interface WorldPlace {
    readonly size: NodeSize;
    readonly surface: Entity;
    readonly description: Entity;
    readonly marks: Entity;
    readonly message: Entity;
    readonly messageText: Entity;
    readonly reset: Entity;
    readonly dividers: readonly DividerNodes[];
    readonly choices: readonly ButtonNodes[];
    readonly directions: Entity | undefined;
}

export type WorldSurfaceNodes = Omit<WorldPlace, "choices" | "directions">;

export const DIRECTIONS: readonly (readonly [action: string, label: string])[] = [["moveLeft", "Left"], ["moveUp", "Up"], ["moveDown", "Down"], ["moveRight", "Right"]];

const RESET = "Reset";
const MESSAGE_ROWS = 1.6;
const DIVIDER_LINE_COLUMNS = 0.3;
const HANDLE_COLUMNS = 1;
const HANDLE_ROWS = 2.2;
const HANDLE_ROW_PARTS = [0.35, 0.65];
const INSET: NodePlace = {x: 0.8, y: 0.4};
const CHOICE_LABELS: Readonly<Record<ExampleDrawing, string>> = {text: "Text", pixels: "Pixels", "3D": "3D"};

export class WorldPlaceBuilder {
    public constructor(private readonly nodes: UiNodes, private readonly widths: FontWidths, private readonly palette: Readonly<DocsPalette>, private readonly plan: WorldPlacePlan) {
    }

    public surfaceIn(parent: Entity): WorldSurfaceNodes {
        const {nodes, plan: {world, size}} = this;
        const surface = nodes.create("world", parent, [
            Object.assign(new UiLayout(), {clip: true}), new UiBox(), Ink.of({fill: "raised"}),
            Object.assign(new UiInteractable(), {press: true}), Object.assign(new UiFocusable(), {focusOnClick: false}),
            fixedSize(size.columns, size.rows), WorldSurface.of(world),
        ]);
        const description = this.descriptionOn(surface), marks = nodes.drawing(surface, "world marks", size), dividers = this.dividersOn(surface);
        const message = nodes.layer(surface, "world message", {columns: size.columns, rows: MESSAGE_ROWS}, {x: 0, y: Math.max(0, size.rows - MESSAGE_ROWS)}, [new UiLayout(), new UiBox(), Ink.of({fill: "raised"}), neverHit()]);
        const messageText = nodes.create("world message text", message, [Object.assign(new UiText(), {overflow: "ellipsis"}), Ink.of({text: "strong"}), fixedSize(size.columns)]);
        this.roundCorners(surface);
        return {size, surface, description, marks, message, messageText, reset: this.resetOn(surface), dividers};
    }

    public choicesIn(parent: Entity): readonly ButtonNodes[] {
        const {nodes, plan: {world, drawings, size}} = this, {metrics} = nodes;
        const row = nodes.row(parent, size.columns, {gap: metrics.buttonGapColumns, justify: "center", paddingTop: metrics.touchPaddingRows, paddingBottom: metrics.touchPaddingRows});
        return drawings.map(drawing => this.buttonIn(row, CHOICE_LABELS[drawing], [WorldButton.of(world, WorldAction.ShowDrawing, drawing)]));
    }

    public directionsIn(parent: Entity): Entity {
        const {nodes, plan: {world, size}} = this, {metrics} = nodes;
        const row = nodes.row(parent, size.columns, {gap: metrics.buttonGapColumns, justify: "center", paddingTop: metrics.touchPaddingRows, paddingBottom: metrics.touchPaddingRows});
        for (const [action, label] of DIRECTIONS) this.buttonIn(row, label, [WorldButton.of(world, WorldAction.Hold, action)], Object.assign(new UiInteractable(), {press: true}));
        return nodes.name(row, "directions");
    }

    private roundCorners(surface: Entity): void {
        const {nodes, palette: {page, line}, plan: {size, isWholeObject}} = this;
        if (nodes.drawsShapes) maskCorners(nodes.linesOf(nodes.drawing(surface, "world corners", size)), size, {radiusPx: CORNER_PX - HAIRLINE_PX, atTop: true, atBottom: isWholeObject}, {outside: page, edge: line});
    }

    private buttonSize(label: string): NodeSize {
        const {metrics} = this.nodes;
        return {columns: buttonColumnsOf(this.widths, metrics, label), rows: this.plan.isByTouch ? metrics.touchButtonRows : metrics.buttonRows};
    }

    private buttonIn(parent: Entity, label: string, more: readonly Component[], interactable?: UiInteractable): ButtonNodes {
        return this.nodes.button(parent, label, this.buttonSize(label), more, interactable);
    }

    private descriptionOn(surface: Entity): Entity {
        const {nodes, plan: {size, alt}, palette} = this;
        return nodes.layer(surface, "world description", size, AT_START, [Object.assign(new UiText(), {text: alt, wrap: "word", foreground: palette.quiet}), neverHit()]);
    }

    private resetOn(surface: Entity): Entity {
        const {columns, rows} = this.buttonSize(RESET), {size, world} = this.plan, inset = this.nodes.drawsShapes ? INSET : AT_START;
        const place = Object.assign(new UiOffset(), {x: size.columns - columns - inset.x, y: Math.max(0, size.rows - rows - inset.y)});
        return this.nodes.name(this.buttonIn(surface, RESET, [place, WorldButton.of(world, WorldAction.Reset)]).entity, "reset");
    }

    private dividersOn(surface: Entity): readonly DividerNodes[] {
        const {nodes, palette, plan: {drawings, isByTouch, size, world}} = this, {metrics} = nodes, columns = isByTouch ? metrics.touchGripColumns : metrics.gripColumns;
        return drawings.slice(1).map((_, index) => {
            const entity = nodes.layer(surface, "divider", {columns, rows: size.rows}, AT_START, [
                Object.assign(new UiInteractable(), {click: false, press: true, drag: true}), Object.assign(new UiFocusable(), {focusOnClick: false}),
                new UiLayout(), new HoldsSideways(), WorldDivider.of(world, index),
            ]);
            const line = nodes.layer(entity, "divider line", {columns: DIVIDER_LINE_COLUMNS, rows: size.rows}, AT_START, [filledBox(palette.page, 0)]);
            const handleRows = Math.min(HANDLE_ROWS, size.rows);
            nodes.layer(entity, "divider handle", {columns: HANDLE_COLUMNS, rows: handleRows}, {x: (columns - HANDLE_COLUMNS) * HALF, y: size.rows * HANDLE_ROW_PARTS[index % HANDLE_ROW_PARTS.length] - handleRows * HALF}, [filledBox(palette.link, metrics.keyCornerRadius)]);
            return {entity, line, columns, lineColumns: DIVIDER_LINE_COLUMNS};
        });
    }
}
