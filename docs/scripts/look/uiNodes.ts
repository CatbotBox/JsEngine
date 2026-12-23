import type {Component, Entity, EntityManager} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {Parent} from "@jsengine/engine/translation";
import {UI_HIT_TEST_MODES, UI_IMAGE_FITS, UiBox, UiFocusable, UiHitTest, UiImage, UiInteractable, UiLayout, UiOffset, UiScale, UiSize, UiText} from "@jsengine/engine/ui";
import {UiLines} from "@jsengine/engine/ui/lines";
import {UiRichText} from "@jsengine/engine/ui/richText";
import type {UiRichTextSpan} from "@jsengine/engine/ui/richText";
import {shrunkPicture} from "../stage/shrunkPicture";
import {Ink} from "./ink";
import {UNIT_ASPECT} from "./readerMetrics";
import type {ReaderMetrics} from "./readerMetrics";

const LINE_CHARACTER = "─";
const UNSCALED = 1;
const PICTURE_PIXELS_PER_ROW = 2;

export type LayoutFields = Partial<Pick<UiLayout, "gap" | "paddingLeft" | "paddingTop" | "paddingRight" | "paddingBottom" | "justify" | "align" | "clip">>;
type TextNode = UiText | UiRichText;

export interface ButtonNodes {
    readonly entity: Entity;
    readonly label: Entity;
}

export interface NodeSize {
    readonly columns: number;
    readonly rows: number;
}

export const NO_SIZE: NodeSize = {columns: 1, rows: 1};
const BUTTON_INK = {text: "link", fill: "raised", activeFill: "line"};

export function fixedSize(width: number, height?: number): UiSize {
    const size = Object.assign(new UiSize(), {widthMode: "fixed", width});
    return height === undefined ? size : Object.assign(size, {heightMode: "fixed", height});
}

export function filledBox(background: TextColor, cornerRadius: number): UiBox {
    return Object.assign(new UiBox(), {background, cornerRadius});
}

export class UiNodes {
    public constructor(private readonly entityManager: EntityManager, private readonly metrics: ReaderMetrics, private readonly drawsShapes: boolean) {
    }

    public column(parent: Entity, columns: number, layout: LayoutFields = {}, more: readonly Component[] = []): Entity {
        return this.create("column", parent, [Object.assign(new UiLayout(), {direction: "column"}, layout), fixedSize(columns), ...more]);
    }

    public row(parent: Entity, columns: number, layout: LayoutFields = {}, more: readonly Component[] = []): Entity {
        return this.create("row", parent, [Object.assign(new UiLayout(), {direction: "row"}, layout), fixedSize(columns), ...more]);
    }

    public richText(parent: Entity, spans: readonly UiRichTextSpan[], columns: number, scale: number = UNSCALED, more: readonly Component[] = []): Entity {
        return this.text("text", parent, Object.assign(new UiRichText(), {spans}), columns, scale, more);
    }

    public code(parent: Entity, spans: readonly UiRichTextSpan[], columns: number, scale: number): Entity {
        return this.text("code", parent, Object.assign(new UiRichText(), {spans, wrap: "none"}), columns, scale, []);
    }

    public plainText(parent: Entity, text: string, columns: number, scale: number = UNSCALED, more: readonly Component[] = []): Entity {
        return this.text("text", parent, Object.assign(new UiText(), {text, wrap: "word"}), columns, scale, more);
    }

    public line(parent: Entity, columns: number, colour: TextColor, more: readonly Component[] = []): Entity {
        if (this.drawsShapes) return this.create("line", parent, [filledBox(colour, 0), fixedSize(columns, this.metrics.hairlineRows), ...more]);
        const line = Object.assign(new UiText(), {text: LINE_CHARACTER.repeat(Math.max(1, Math.floor(columns))), foreground: colour});
        return this.create("line", parent, [line, fixedSize(columns, 1), ...more]);
    }

    public box(parent: Entity, width: number, height: number, more: readonly Component[] = []): Entity {
        return this.create("box", parent, [fixedSize(width, height), ...more]);
    }

    public label(parent: Entity, text: string, columns: number, ink: string, look: Partial<Pick<UiText, "alignX" | "overflow">> = {}): Entity {
        return this.text("label", parent, Object.assign(new UiText(), {text, overflow: "ellipsis"}, look), columns, this.metrics.smallScale, [Ink.of({text: ink})]);
    }

    public colouredLabel(parent: Entity, spans: readonly UiRichTextSpan[], columns: number): Entity {
        return this.text("label", parent, Object.assign(new UiRichText(), {spans, wrap: "none"}), columns, this.metrics.smallScale, []);
    }

    public button(parent: Entity, text: string, {columns, rows}: NodeSize, more: readonly Component[]): ButtonNodes {
        const entity = this.create("button", parent, [
            Object.assign(new UiLayout(), {direction: "row", align: "center"}), Object.assign(new UiBox(), {cornerRadius: this.metrics.cornerRadius}), Ink.of(BUTTON_INK),
            new UiInteractable(), new UiFocusable(), fixedSize(columns, rows), ...more,
        ]);
        const label = this.label(entity, text, columns, BUTTON_INK.text, {alignX: "center"});
        this.name(label, "button text");
        return {entity, label};
    }

    public layer(parent: Entity, name: string, {columns, rows}: NodeSize, more: readonly Component[]): Entity {
        return this.create(name, parent, [new UiOffset(), fixedSize(columns, rows), ...more]);
    }

    public marks(parent: Entity, name: string): Entity {
        return this.layer(parent, name, NO_SIZE, [new UiLines(), Object.assign(new UiHitTest(), {mode: UI_HIT_TEST_MODES.never})]);
    }

    public picture(parent: Entity, image: SpriteImage, columns: number): void {
        const rows = this.pictureRows(image, columns);
        this.create("picture", parent, [this.imageOf(image, {columns, rows}), fixedSize(columns, rows)]);
    }

    public imageOf(image: SpriteImage, {columns, rows}: NodeSize): UiImage {
        const shown = this.drawsShapes ? image : shrunkPicture(image, Math.floor(columns), rows * PICTURE_PIXELS_PER_ROW);
        return Object.assign(new UiImage(), {image: shown, fit: this.drawsShapes ? UI_IMAGE_FITS.stretch : UI_IMAGE_FITS.natural});
    }

    public pictureRows(image: SpriteImage, columns: number): number {
        const rows = columns * image.sizeY / image.sizeX * UNIT_ASPECT;
        return this.drawsShapes ? rows : Math.max(1, Math.round(rows));
    }

    public move(entity: Entity, place: {readonly x: number, readonly y: number}): void {
        Object.assign(this.entityManager.getComponent<UiOffset>(entity, UiOffset)!, place);
    }

    public name(entity: Entity, name: string): Entity {
        this.entityManager.setName(entity, name);
        return entity;
    }

    public create(name: string, parent: Entity, components: readonly Component[]): Entity {
        return this.entityManager.createEntity(name, [new Parent(parent), ...components]);
    }

    private text(name: string, parent: Entity, text: TextNode, columns: number, scale: number, more: readonly Component[]): Entity {
        const scaling = scale === UNSCALED ? [] : [Object.assign(new UiScale(), {scale})];
        return this.create(name, parent, [text, fixedSize(columns), ...scaling, ...more]);
    }
}
