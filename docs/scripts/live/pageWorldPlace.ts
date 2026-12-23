import type {Entity, World} from "@jsengine/engine/core";
import {NO_TAB_STOP, UiBox, UiFocusable, UiInteractable, UiLayout, UiOffset, UiText} from "@jsengine/engine/ui";
import type {DocsPalette} from "../../generated/config";
import {Ink} from "../look/ink";
import {buttonColumnsOf} from "../look/textWidth";
import type {FontWidths} from "../look/textWidth";
import {fixedSize, neverHit, RAISED_BUTTON_INK} from "../look/uiNodes";
import type {ButtonNodes, NodeSize, UiNodes} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";
import {WorldAction, WorldButton, WorldSurface} from "./components";
import type {WorldPlace} from "./worldPlace";

export interface PageWorldPlan {
    readonly world: World;
    readonly nodes: UiNodes;
    readonly widths: FontWidths;
    readonly palette: Readonly<DocsPalette>;
    readonly view: NodeSize;
    readonly isByTouch: boolean;
}

export interface PageWorldPlace extends WorldPlace {
    readonly pause: ButtonNodes;
    readonly surfaceRow: number;
}

export const PAUSE = "Pause";
export const GO_ON = "Go on";
const ROWS_BEYOND_VIEW = 3;

const RESET = "Reset";
const SIDES = 2;
const INSET_COLUMNS = 2.4;
const INSET_ROWS = 1;
const MESSAGE_COLUMNS = 34;

export function addPageWorld({world, nodes, widths, view, isByTouch}: PageWorldPlan, article: Entity, controls: Entity, index: number): PageWorldPlace {
    const {metrics} = nodes, size = {columns: view.columns, rows: view.rows + SIDES * ROWS_BEYOND_VIEW}, rows = isByTouch ? metrics.touchButtonRows : metrics.buttonRows, surfaceRow = -metrics.topRows - ROWS_BEYOND_VIEW;
    const surface = nodes.layer(article, "page world", size, {x: 0, y: surfaceRow}, [
        Object.assign(new UiLayout(), {clip: true}), Object.assign(new UiInteractable(), {press: true}),
        Object.assign(new UiFocusable(), {focusOnClick: false, tabIndex: NO_TAB_STOP}), WorldSurface.of(index),
    ]);
    const marks = nodes.drawing(surface, "world marks", size), top = view.rows - rows - INSET_ROWS;
    let right = view.columns - INSET_COLUMNS;
    const buttonAt = (label: string, longest: string, action: WorldAction): ButtonNodes => {
        const columns = buttonColumnsOf(widths, metrics, longest);
        right -= columns;
        const button = nodes.button(controls, label, {columns, rows}, [Object.assign(new UiOffset(), {x: right, y: top}), WorldButton.of(index, action)]);
        writeInto(world, button.entity, Ink, RAISED_BUTTON_INK);
        right -= metrics.buttonGapColumns;
        return button;
    };
    const pause = buttonAt(PAUSE, PAUSE, WorldAction.Pause), reset = buttonAt(RESET, RESET, WorldAction.Reset).entity;
    const messageColumns = Math.min(MESSAGE_COLUMNS, view.columns - SIDES * INSET_COLUMNS);
    const message = nodes.layer(controls, "world message", {columns: messageColumns, rows: SIDES}, {x: view.columns - INSET_COLUMNS - messageColumns, y: top - SIDES - metrics.buttonGapColumns}, [new UiLayout(), new UiBox(), Ink.of({fill: "raised"}), neverHit()]);
    const messageText = nodes.create("world message text", message, [Object.assign(new UiText(), {wrap: "word"}), Ink.of({text: "strong"}), fixedSize(messageColumns)]);
    return {size, surface, marks, message, messageText, reset, pause, surfaceRow, dividers: [], choices: [], directions: undefined};
}

