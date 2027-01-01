import type {Component, Entity, World} from "@jsengine/engine/core";
import {NO_TAB_STOP, UiBox, UiFocusable, UiInteractable, UiLayout, UiOffset, UiText} from "@jsengine/engine/ui";
import type {DocsPalette} from "../../generated/resources";
import {Ink} from "../look/ink";
import {buttonColumnsOf} from "../look/textWidth";
import type {FontWidths} from "../look/textWidth";
import {fixedSize, neverHit, RAISED_BUTTON_INK} from "../look/uiNodes";
import type {ButtonNodes, NodePlace, NodeSize, UiNodes} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import type {TextArea} from "../shell/shellLayout";
import {WorldAction, WorldButton, WorldSurface} from "./components";
import type {WorldPlace} from "./worldPlace";

export interface PageWorldPlan {
    readonly world: World;
    readonly nodes: UiNodes;
    readonly widths: FontWidths;
    readonly palette: Readonly<DocsPalette>;
    readonly view: NodeSize;
    readonly widest: TextArea;
    readonly isByTouch: boolean;
}

export const PAUSE = "Pause";
export const GO_ON = "Go on";
export const RESET = "Reset";
const ROWS_BEYOND_VIEW = 3;
const SIDES = 2;
const INSET_COLUMNS = 2.4;
const INSET_ROWS = 1;
const GAP_ROWS = 0.4;
const MESSAGE_ROWS = 12;

export function pageSurfaceRowOf({nodes: {metrics}}: Pick<PageWorldPlan, "nodes">): number {
    return -metrics.topRows - ROWS_BEYOND_VIEW;
}

export function worldSurface({nodes}: PageWorldPlan, parent: Entity, name: string, size: NodeSize, place: NodePlace, world: number): Entity {
    return nodes.layer(parent, name, size, place, [
        Object.assign(new UiLayout(), {clip: true}), Object.assign(new UiInteractable(), {press: true}),
        Object.assign(new UiFocusable(), {focusOnClick: false, tabIndex: NO_TAB_STOP}), WorldSurface.of(world),
    ]);
}

export function raisedButton({world, nodes}: PageWorldPlan, parent: Entity, label: string, size: NodeSize, place: NodePlace, more: Component): ButtonNodes {
    const button = nodes.button(parent, label, size, [Object.assign(new UiOffset(), place), more]);
    writeInto(world, button.entity, Ink, RAISED_BUTTON_INK);
    return button;
}

export function messageAbove({nodes}: PageWorldPlan, parent: Entity, {columns, rows}: NodeSize, place: NodePlace): Pick<WorldPlace, "message" | "messageText"> {
    const {codePaddingColumns: across, codePaddingRows: down} = nodes.metrics;
    const message = nodes.layer(parent, "world message", {columns, rows}, place, [Object.assign(new UiLayout(), {direction: "column", justify: "end"}), neverHit()]);
    const box = nodes.column(message, columns, {paddingLeft: across, paddingRight: across, paddingTop: down, paddingBottom: down}, [new UiBox(), Ink.of({fill: "raised"})]);
    const messageText = nodes.create("world message text", box, [Object.assign(new UiText(), {wrap: "word"}), Ink.of({text: "strong"}), fixedSize(columns - SIDES * across)]);
    return {message, messageText};
}

export function addPageWorld(plan: PageWorldPlan, article: Entity, controls: Entity, index: number): WorldPlace {
    const {nodes, widths, view, widest, isByTouch} = plan, {metrics} = nodes, size = {columns: view.columns, rows: view.rows + SIDES * ROWS_BEYOND_VIEW};
    const surface = worldSurface(plan, article, "page world", size, {x: 0, y: pageSurfaceRowOf(plan)}, index), marks = nodes.drawing(surface, "world marks", size);
    const rows = isByTouch ? metrics.touchButtonRows : metrics.buttonRows, columns = Math.max(...[PAUSE, GO_ON, RESET].map(label => buttonColumnsOf(widths, metrics, label)));
    const x = view.columns - INSET_COLUMNS - columns, pauseRow = view.rows - INSET_ROWS - rows, resetRow = pauseRow - GAP_ROWS - rows;
    const pause = raisedButton(plan, controls, PAUSE, {columns, rows}, {x, y: pauseRow}, WorldButton.of(index, WorldAction.Pause));
    const reset = raisedButton(plan, controls, RESET, {columns, rows}, {x, y: resetRow}, WorldButton.of(index, WorldAction.Reset)).entity;
    const messageLeft = widest.left + widest.columns + metrics.buttonGapColumns, messageRows = Math.min(MESSAGE_ROWS, resetRow - GAP_ROWS);
    const message = messageAbove(plan, controls, {columns: view.columns - INSET_COLUMNS - messageLeft, rows: messageRows}, {x: messageLeft, y: resetRow - GAP_ROWS - messageRows});
    return {form: "page", controls: {pause, strip: undefined}, size, surface, marks, ...message, reset, dividers: [], choices: [], directions: undefined};
}
