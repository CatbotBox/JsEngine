import type {Component, Entity, EntityManager, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Parent} from "@jsengine/engine/translation";
import {UI_HIT_TEST_MODES, UI_IMAGE_FITS, UiBox, UiFocusable, UiHitTest, UiImage, UiInteractable, UiLayout, UiOffset, UiScale, UiSize, UiText} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {UiRichText} from "@jsengine/engine/ui/richText";
import type {UiRichTextSpan} from "@jsengine/engine/ui/richText";
import type {WorldShape} from "../text/exampleMarker";
import {Ink} from "./ink";
import {drawsShapes, readerMetricsOf, UNIT_ASPECT} from "./readerMetrics";
import type {ReaderMetrics} from "./readerMetrics";
import {shrunkPicture} from "./shrunkPicture";

const LINE_CHARACTER = "─";
const UNSCALED = 1;
const PICTURE_PIXELS_PER_ROW = 2;
const LEAST_ROWS = 1;
const LEAST_COLUMNS = 1;

export type LayoutFields = Partial<Pick<UiLayout, "gap" | "paddingLeft" | "paddingTop" | "paddingRight" | "paddingBottom" | "justify" | "align" | "clip">>;

export interface ButtonNodes {
    readonly entity: Entity;
    readonly label: Entity;
}

export interface NodeSize {
    readonly columns: number;
    readonly rows: number;
}

export interface NodePlace {
    readonly x: number;
    readonly y: number;
}

export const NO_SIZE: NodeSize = {columns: 1, rows: 1};
export const AT_START: NodePlace = {x: 0, y: 0};
export const BUTTON_INK = {text: "link", fill: "raised", activeFill: "hovered"};
export const RAISED_BUTTON_INK = {text: "link", fill: "hovered", activeFill: "line"};

export function fixedSize(width: number, height?: number): UiSize {
    const size = Object.assign(new UiSize(), {widthMode: "fixed", width});
    return height === undefined ? size : Object.assign(size, {heightMode: "fixed", height});
}

export function filledBox(background: TextColor, cornerRadius: number): UiBox {
    return Object.assign(new UiBox(), {background, cornerRadius});
}

export function neverHit(): UiHitTest {
    return Object.assign(new UiHitTest(), {mode: UI_HIT_TEST_MODES.never});
}

export function alwaysHit(): UiHitTest {
    return Object.assign(new UiHitTest(), {mode: UI_HIT_TEST_MODES.always});
}

export class UiNodes {
    public constructor(private readonly entityManager: EntityManager, public readonly metrics: ReaderMetrics, public readonly drawsShapes: boolean) {
    }

    public column(parent: Entity, columns: number, layout: LayoutFields = {}, more: readonly Component[] = []): Entity {
        return this.create("column", parent, [Object.assign(new UiLayout(), {direction: "column"}, layout), fixedSize(columns), ...more]);
    }

    public row(parent: Entity, columns: number, layout: LayoutFields = {}, more: readonly Component[] = []): Entity {
        return this.create("row", parent, [Object.assign(new UiLayout(), {direction: "row"}, layout), fixedSize(columns), ...more]);
    }

    public plainText(parent: Entity, text: string, columns: number, scale: number = UNSCALED, more: readonly Component[] = []): Entity {
        const scaling = scale === UNSCALED ? [] : [Object.assign(new UiScale(), {scale})];
        return this.create("text", parent, [Object.assign(new UiText(), {text, wrap: "word"}), fixedSize(columns), ...scaling, ...more]);
    }

    public richText(parent: Entity, spans: readonly UiRichTextSpan[], columns: number, scale: number = UNSCALED): Entity {
        const scaling = scale === UNSCALED ? [] : [Object.assign(new UiScale(), {scale})];
        return this.create("text", parent, [Object.assign(new UiRichText(), {spans}), fixedSize(columns), ...scaling]);
    }

    public textLine(parent: Entity, spans: readonly UiRichTextSpan[], columns: number, {x, y}: NodePlace, more: readonly Component[] = []): Entity {
        return this.create("text line", parent, [Object.assign(new UiRichText(), {spans, wrap: "none"}), Object.assign(new UiOffset(), {x, y}), fixedSize(columns, LEAST_ROWS), ...more]);
    }

    public line(parent: Entity, columns: number, colour: TextColor): Entity {
        if (this.drawsShapes) return this.create("line", parent, [filledBox(colour, 0), fixedSize(columns, this.metrics.hairlineRows)]);
        const line = Object.assign(new UiText(), {text: LINE_CHARACTER.repeat(Math.max(LEAST_COLUMNS, Math.floor(columns))), foreground: colour});
        return this.create("line", parent, [line, fixedSize(columns, LEAST_ROWS)]);
    }

    public button(parent: Entity, text: string, {columns, rows}: NodeSize, more: readonly Component[], interactable: UiInteractable = new UiInteractable()): ButtonNodes {
        const {smallScale, cornerRadius} = this.metrics;
        const entity = this.create("button", parent, [
            Object.assign(new UiLayout(), {direction: "row", align: "center"}), Object.assign(new UiBox(), {cornerRadius}), Ink.of(BUTTON_INK),
            interactable, new UiFocusable(), fixedSize(columns, rows), ...more,
        ]);
        const label = this.create("button text", entity, [
            Object.assign(new UiText(), {text, overflow: "ellipsis", alignX: "center"}), Ink.of({text: BUTTON_INK.text}), fixedSize(columns),
            ...smallScale === UNSCALED ? [] : [Object.assign(new UiScale(), {scale: smallScale})],
        ]);
        return {entity, label};
    }

    public layer(parent: Entity, name: string, {columns, rows}: NodeSize, {x, y}: NodePlace, more: readonly Component[] = []): Entity {
        return this.create(name, parent, [Object.assign(new UiOffset(), {x, y}), fixedSize(columns, rows), ...more]);
    }

    public drawing(parent: Entity, name: string, size: NodeSize = NO_SIZE): Entity {
        return this.layer(parent, name, size, AT_START, [new UiLines(), neverHit()]);
    }

    public linesOf(drawing: Entity): UiLines {
        return this.entityManager.getComponent<UiLines>(drawing, UiLines)!;
    }

    public imageOf(image: SpriteImage, {columns, rows}: NodeSize): UiImage {
        const shown = this.drawsShapes ? image : shrunkPicture(image, Math.floor(columns), rows * PICTURE_PIXELS_PER_ROW);
        return Object.assign(new UiImage(), {image: shown, fit: this.drawsShapes ? UI_IMAGE_FITS.stretch : UI_IMAGE_FITS.natural});
    }

    public pictureRows(image: SpriteImage, columns: number): number {
        return this.rowsOfShape({width: image.sizeX, height: image.sizeY}, columns);
    }

    public rowsOfShape({width, height}: WorldShape, columns: number): number {
        const rows = columns * height / width * UNIT_ASPECT;
        return this.drawsShapes ? rows : Math.max(LEAST_ROWS, Math.round(rows));
    }

    public name(entity: Entity, name: string): Entity {
        this.entityManager.setName(entity, name);
        return entity;
    }

    public create(name: string, parent: Entity, components: readonly Component[]): Entity {
        return this.entityManager.createEntity(name, [new Parent(parent), ...components]);
    }
}

export function uiNodesOf(world: World): UiNodes {
    return new UiNodes(world.entityManager, readerMetricsOf(world), drawsShapes(world));
}
