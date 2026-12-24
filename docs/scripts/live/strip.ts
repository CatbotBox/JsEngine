import type {Entity} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {UiBox} from "@jsengine/engine/ui";
import {Ink} from "../look/ink";
import {buttonColumnsOf} from "../look/textWidth";
import type {ButtonNodes} from "../look/uiNodes";
import {setShown} from "../shell/shellSize";
import {WorldAction, WorldButton} from "./components";
import type {LiveWorld} from "./liveWorld";
import {GO_ON, messageAbove, PAUSE, raisedButton, RESET, worldSurface} from "./pageWorldPlace";
import type {PageWorldPlan} from "./pageWorldPlace";
import type {WorldPlace} from "./worldPlace";

const STRIP_ROWS = 6;
const FOLDED_ROWS = 2.6;
const INSET_COLUMNS = 1;
const INSET_ROWS = 0.4;
const SIDES = 2;
const FOLD = "Hide";
const UNFOLD = "Show the example";

export function stripRowsOf({isFolded}: Pick<LiveWorld, "isFolded">): number {
    return isFolded ? FOLDED_ROWS : STRIP_ROWS;
}

export function addStrip(plan: PageWorldPlan, controls: Entity, index: number): WorldPlace {
    const {world, nodes, widths, palette, view: {columns, rows: viewRows}, isByTouch} = plan, {metrics} = nodes, {hairlineRows, buttonGapColumns} = metrics;
    const size = {columns, rows: STRIP_ROWS - hairlineRows}, buttonRows = isByTouch ? metrics.touchButtonRows : metrics.buttonRows;
    const body = nodes.layer(controls, "strip", {columns, rows: STRIP_ROWS}, {x: 0, y: viewRows - STRIP_ROWS});
    const bar = nodes.layer(controls, "folded strip", {columns, rows: FOLDED_ROWS}, {x: 0, y: viewRows - FOLDED_ROWS}, [new UiBox(), Ink.of({fill: "raised"})]);
    for (const part of [body, bar]) nodes.line(nodes.layer(part, "strip edge", {columns, rows: hairlineRows}, {x: 0, y: 0}), columns, palette.line);
    const surface = worldSurface(plan, body, "strip world", size, {x: 0, y: hairlineRows}, index), marks = nodes.drawing(surface, "world marks", size);
    const y = STRIP_ROWS - INSET_ROWS - buttonRows;
    let right = columns - INSET_COLUMNS;
    const buttonAt = (label: string, longest: string, action: WorldAction): ButtonNodes => {
        const width = buttonColumnsOf(widths, metrics, longest);
        right -= width;
        const button = raisedButton(plan, body, label, {columns: width, rows: buttonRows}, {x: right, y}, WorldButton.of(index, action));
        right -= buttonGapColumns;
        return button;
    };
    const fold = buttonAt(FOLD, FOLD, WorldAction.Fold).entity, pause = buttonAt(PAUSE, PAUSE.length > GO_ON.length ? PAUSE : GO_ON, WorldAction.Pause), reset = buttonAt(RESET, RESET, WorldAction.Reset).entity;
    const unfoldColumns = buttonColumnsOf(widths, metrics, UNFOLD);
    const unfold = raisedButton(plan, bar, UNFOLD, {columns: unfoldColumns, rows: buttonRows}, {x: columns - INSET_COLUMNS - unfoldColumns, y: (FOLDED_ROWS - buttonRows) * HALF}, WorldButton.of(index, WorldAction.Fold)).entity;
    const message = messageAbove(plan, body, {columns: columns - SIDES * INSET_COLUMNS, rows: y}, {x: INSET_COLUMNS, y: 0});
    setShown(world, bar, false);
    return {form: "strip", controls: {pause, strip: {body, bar, fold, unfold}}, size, surface, marks, ...message, reset, dividers: [], choices: [], directions: undefined};
}
