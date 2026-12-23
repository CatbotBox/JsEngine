import type {Entity, World} from "@jsengine/engine/core";
import {UiBox, UiFocusable, UiInteractable, UiLayout, UiOffset, UiSize, UiText} from "@jsengine/engine/ui";
import {HALF} from "@jsengine/engine/math";
import {Ink} from "../look/ink";
import {UNIT_ASPECT} from "../look/readerMetrics";
import {fixedSize} from "../look/uiNodes";
import type {NodeSize, UiNodes} from "../look/uiNodes";
import {writeInto} from "../look/writeInto";

const TRACK_ROWS = 0.18;
const THUMB_ROWS = 0.62;
const THUMB_COLUMNS = THUMB_ROWS / UNIT_ASPECT;
const ROUND = 1;
const FILLED_CHARACTER = "━";
const REST_CHARACTER = "─";
const THUMB_CHARACTER = "●";

export interface StageSlider {
    readonly entity: Entity;

    show(part: number, isFocused: boolean): void;

    partAt(columns: number): number;
}

function clampedPart(part: number): number {
    return Math.max(0, Math.min(1, part));
}

function createSlider(nodes: UiNodes, parent: Entity, size: NodeSize): Entity {
    return nodes.create("slider", parent, [
        Object.assign(new UiLayout(), {direction: "row"}), new UiBox(), new UiFocusable(), fixedSize(size.columns, size.rows),
        Object.assign(new UiInteractable(), {click: false, press: true, drag: true}),
    ]);
}

export function drawnSlider(world: World, nodes: UiNodes, parent: Entity, size: NodeSize): StageSlider {
    const entity = createSlider(nodes, parent, size), travel = size.columns - THUMB_COLUMNS;
    const bar = (name: string, ink: string, columns: number): Entity => nodes.create(name, entity, [
        Object.assign(new UiOffset(), {x: THUMB_COLUMNS * HALF, y: (size.rows - TRACK_ROWS) * HALF}),
        Object.assign(new UiBox(), {cornerRadius: ROUND}), Ink.of({fill: ink}), fixedSize(columns, TRACK_ROWS),
    ]);
    bar("slider track", "line", travel);
    const fill = bar("slider fill", "accent", 0);
    const thumb = nodes.create("slider thumb", entity, [
        Object.assign(new UiOffset(), {y: (size.rows - THUMB_ROWS) * HALF}),
        Object.assign(new UiBox(), {cornerRadius: ROUND}), Ink.of({fill: "accent"}), fixedSize(THUMB_COLUMNS, THUMB_ROWS),
    ]);
    return {
        entity,
        show: (part, isFocused) => {
            writeInto(world, fill, UiSize, {width: part * travel});
            writeInto(world, thumb, UiOffset, {x: part * travel});
            writeInto(world, thumb, Ink, {fill: isFocused ? "strong" : "accent"});
        },
        partAt: columns => clampedPart((columns - THUMB_COLUMNS * HALF) / travel),
    };
}

export function writtenSlider(world: World, nodes: UiNodes, parent: Entity, size: NodeSize): StageSlider {
    const entity = createSlider(nodes, parent, size), steps = size.columns - 1;
    const text = (name: string, ink: string): Entity => nodes.create(name, entity, [new UiText(), Ink.of({text: ink}), new UiSize()]);
    const fill = text("slider fill", "accent"), rest = text("slider track", "quiet");
    return {
        entity,
        show: (part, isFocused) => {
            const filled = Math.round(part * steps);
            writeInto(world, fill, UiText, {text: FILLED_CHARACTER.repeat(filled) + THUMB_CHARACTER});
            writeInto(world, fill, Ink, {text: isFocused ? "strong" : "accent"});
            writeInto(world, rest, UiText, {text: REST_CHARACTER.repeat(steps - filled)});
        },
        partAt: columns => clampedPart((columns - HALF) / steps),
    };
}
