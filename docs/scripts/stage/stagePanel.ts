import type {Entity, World} from "@jsengine/engine/core";
import {UiInteractable, UiLayout, UiScroll, UiSize} from "@jsengine/engine/ui";
import {Ink} from "../look/ink";
import {paletteOf} from "../look/readerLook";
import type {ReaderMetrics} from "../look/readerMetrics";
import {buttonColumnsOf} from "../look/textWidth";
import type {TextWidth} from "../look/textWidth";
import {fixedSize} from "../look/uiNodes";
import type {ButtonNodes, NodeSize, UiNodes} from "../look/uiNodes";
import {DirectionButton, HoldsTouch, StageAction, StageButton} from "./components";
import {controlName} from "./exampleControl";
import type {ExampleControl} from "./stageExample";
import {detailColumnsOf} from "./stageMeasures";
import type {StageMeasures} from "./stageMeasures";
import {drawnSlider, writtenSlider} from "./stageSlider";
import type {StageSlider} from "./stageSlider";

export const PAUSE = "Pause";
export const PLAY = "Play";

const STEP = "Step";
const SLOW = "Slow";
const START_AGAIN = "Start again";
const RESET = "reset";
const BACK_TO_TEXT = "Back to the text";
const MESSAGE_GAP_COLUMNS = 1;
const DIRECTIONS: readonly (readonly [string, string])[] = [["moveLeft", "Left"], ["moveUp", "Up"], ["moveDown", "Down"], ["moveRight", "Right"]];

export const DIRECTION_ACTIONS: readonly string[] = DIRECTIONS.map(([action]) => action);

export interface ControlNodes {
    readonly control: ExampleControl;
    readonly slider: StageSlider;
    readonly toggle: ButtonNodes;
    readonly value: Entity;
    readonly reset: Entity;
}

export interface StagePanel {
    readonly entity: Entity;
    readonly measures: StageMeasures;
    readonly pauseOrPlay: ButtonNodes;
    readonly step: ButtonNodes;
    readonly slow: ButtonNodes;
    readonly message: Entity;
    readonly messageColumns: {readonly alone: number, readonly besideButton: number};
    readonly backToText: Entity;
    readonly directions: Entity;
    readonly controls: readonly ControlNodes[];
    readonly list: Entity;
    readonly listColumns: number;
}

export interface PanelPlan {
    readonly world: World;
    readonly nodes: UiNodes;
    readonly metrics: ReaderMetrics;
    readonly widthOf: TextWidth;
    readonly measures: StageMeasures;
    readonly controls: readonly ExampleControl[];
}

function filling(): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fill", heightMode: "fill"});
}

export function buildStagePanel(plan: PanelPlan, slot: Entity): StagePanel {
    const {nodes, measures} = plan, {room: {columns, isBesideText, isTouched}, gapRows} = measures;
    const layout = Object.assign(new UiLayout(), {direction: "column", paddingTop: gapRows, gap: gapRows});
    const entity = nodes.create("stage panel", slot, [layout, isBesideText ? filling() : new UiSize()]);
    const message = isTouched ? messageArea(plan, entity) : undefined;
    const time = timeRow(plan, entity);
    const shownMessage = message ?? messageArea(plan, entity);
    const details = isBesideText
        ? nodes.create("stage details", entity, [Object.assign(new UiLayout(), {direction: "column", gap: gapRows}), new UiScroll(), Object.assign(new UiInteractable(), {click: false, wheel: true}), filling()])
        : nodes.name(nodes.column(entity, columns, {gap: gapRows}), "stage details");
    const listColumns = detailColumnsOf(measures.room);
    const rows = nodes.name(nodes.column(details, listColumns), "controls");
    const controls = plan.controls.map(control => controlRow(plan, rows, control));
    return {entity, measures, ...time, ...shownMessage, controls, list: nodes.name(nodes.column(details, listColumns), "world list"), listColumns};
}

function timeRow({nodes, widthOf, metrics, measures: {room, buttonRows}}: PanelPlan, parent: Entity): Pick<StagePanel, "pauseOrPlay" | "step" | "slow"> {
    const row = nodes.name(nodes.row(parent, room.columns, {gap: metrics.buttonGapColumns}), "time row");
    const texts = [PAUSE, STEP, SLOW, START_AGAIN], wanted = texts.reduce((total, text) => total + buttonColumnsOf(widthOf, metrics, text), 0);
    const missing = Math.max(0, wanted + metrics.buttonGapColumns * (texts.length - 1) - room.columns);
    const button = (text: string, action: StageAction): ButtonNodes =>
        nodes.button(row, text, {columns: buttonColumnsOf(widthOf, metrics, text) - missing / texts.length, rows: buttonRows}, [StageButton.of(action)]);
    const time = {pauseOrPlay: button(PAUSE, StageAction.PauseOrPlay), step: button(STEP, StageAction.Step), slow: button(SLOW, StageAction.Slow)};
    button(START_AGAIN, StageAction.StartAgain);
    return time;
}

function messageArea({nodes, widthOf, metrics, measures: {room: {columns}, messageRows, buttonRows}}: PanelPlan, parent: Entity): Pick<StagePanel, "message" | "messageColumns" | "backToText" | "directions"> {
    const area = nodes.create("stage message", parent, [Object.assign(new UiLayout(), {direction: "row", align: "center"}), Object.assign(new UiSize(), {widthMode: "fixed", width: columns, minHeight: messageRows})]);
    const backColumns = buttonColumnsOf(widthOf, metrics, BACK_TO_TEXT);
    const messageColumns = {alone: columns, besideButton: columns - backColumns - MESSAGE_GAP_COLUMNS};
    const message = nodes.name(nodes.plainText(area, "", columns, metrics.smallScale, [Ink.of({text: "quiet"})]), "stage message text");
    const backToText = nodes.button(area, BACK_TO_TEXT, {columns: backColumns, rows: buttonRows}, [StageButton.of(StageAction.BackToText)]);
    const directions = nodes.name(nodes.row(area, columns, {gap: metrics.buttonGapColumns}), "direction buttons");
    const size = {columns: (columns - metrics.buttonGapColumns * (DIRECTIONS.length - 1)) / DIRECTIONS.length, rows: buttonRows};
    for (const [action, name] of DIRECTIONS) nodes.button(directions, name, size, [new HoldsTouch(), DirectionButton.of(action), Object.assign(new UiInteractable(), {press: true})]);
    return {message, messageColumns, backToText: backToText.entity, directions};
}

function controlRow(plan: PanelPlan, parent: Entity, control: ExampleControl): ControlNodes {
    const {world, nodes, metrics, measures: {room, control: {rows, isOnOneLine, labelColumns, sliderColumns, sliderRows}}} = plan;
    const columns = detailColumnsOf(room), size: NodeSize = {columns: sliderColumns, rows: sliderRows};
    const whole = nodes.create("control", parent, [Object.assign(new UiLayout(), {direction: isOnOneLine ? "row" : "column"}), fixedSize(columns, rows)]);
    nameOf(plan, whole, control, {columns: labelColumns, rows: rows - (isOnOneLine ? 0 : sliderRows)});
    const line = nodes.create("control line", whole, [Object.assign(new UiLayout(), {direction: "row", align: "center"}), fixedSize(columns - (isOnOneLine ? labelColumns : 0), sliderRows)]);
    const slider = room.drawsShapes ? drawnSlider(world, nodes, line, size) : writtenSlider(world, nodes, line, size);
    const toggle = nodes.button(line, "", {columns: metrics.valueColumns, rows: sliderRows}, [StageButton.of(StageAction.SwitchControl, control.key)]);
    const value = nodes.name(nodes.label(line, "", metrics.valueColumns, "strong", {alignX: "end"}), "control value");
    nodes.name(nodes.box(line, metrics.resetGapColumns, sliderRows), "reset gap");
    const reset = nodes.button(line, RESET, {columns: metrics.resetColumns, rows: metrics.buttonRows}, [StageButton.of(StageAction.ResetControl, control.key)]);
    return {control, slider, toggle, value, reset: reset.entity};
}

function nameOf({world, nodes}: PanelPlan, line: Entity, {component, words}: ExampleControl, {columns, rows}: NodeSize): void {
    const {quiet, text} = paletteOf(world), row = nodes.create("control words", line, [Object.assign(new UiLayout(), {direction: "row", align: "center"}), fixedSize(columns, rows)]);
    nodes.name(nodes.colouredLabel(row, [{text: controlName(component), foreground: quiet}, {text: words, foreground: text}], columns), "control name");
}
