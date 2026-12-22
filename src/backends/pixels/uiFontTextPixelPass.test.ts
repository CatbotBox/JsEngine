import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {BAR_ASCENT_PER_EM, BAR_DESCENT_PER_EM, BAR_INK_WIDTH_PX, BarGlyphCanvas} from "../../engine/testing/barGlyphCanvas";
import {World} from "../../engine/core/world";
import type {Entity, EntityManager} from "../../engine/core";
import {HALF} from "../../engine/math/units";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {quantisedAdvanceUnits} from "../../engine/rendering/text/canvasFontFace";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {PixelFontGlyphSource} from "../../engine/rendering/text/pixelFontGlyphSource";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import {installUiFontText} from "../../engine/ui/font/uiFontTextSystem";
import {UiLayout} from "../../engine/ui/node/uiLayout";
import {UiSize} from "../../engine/ui/node/uiSize";
import {UiText} from "../../engine/ui/node/uiText";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {DRAWN_TILE_SIZE_PX} from "./pixelDrawnTiles";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";

const SIZE = {widthPx: 240, heightPx: 160};
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const SIZE_ROWS = 0.75;
const A_ADVANCE_PER_EM = 0.3;
const SETTLE_STEPS = 3;
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const BACKGROUND_RGB = 0x000000;
const YELLOW_RGB = resolveTextColorRgb(TextColor.YELLOW, BACKGROUND_RGB);
const LOOK_DEFAULT_RGB = 0xd8dee9;
const SIX_GLYPHS = "aaaaaa";
const CLIP_WIDTH_UNITS = 1;
const WIDE_UNITS = 4;
const DRAWN = 1;
const NOT_DRAWN = 0;
const FIRST_ROW_X = 0;
const FONT_PX = SIZE_ROWS * UNIT_HEIGHT_PX;
const ASCENT_PX = BAR_ASCENT_PER_EM * FONT_PX;
const BASELINE_PX = Math.round((UNIT_HEIGHT_PX - ASCENT_PX - BAR_DESCENT_PER_EM * FONT_PX) * HALF + ASCENT_PX);
const INK_TOP_PX = BASELINE_PX - Math.round(ASCENT_PX);
const INK_ROW_PX = BASELINE_PX - 1;
const ADVANCE_PX = quantisedAdvanceUnits(A_ADVANCE_PER_EM * SIZE_ROWS * SCREEN_UNIT_HEIGHT_PER_WIDTH) * UNIT_WIDTH_PX;

interface Rendered {
    readonly frame: PixelFrame;
    readonly framebuffer: PixelFramebuffer;
}

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function litColumns(frame: PixelFrame, y: number): number[] {
    const columns: number[] = [];
    for (let x = 0; x < frame.widthPx; x++) if (rgbAt(frame, x, y) === YELLOW_RGB) columns.push(x);
    return columns;
}

function litRows(frame: PixelFrame, x: number): number[] {
    const rows: number[] = [];
    for (let y = 0; y < frame.heightPx; y++) if (rgbAt(frame, x, y) === YELLOW_RGB) rows.push(y);
    return rows;
}

function pensPx(text: string): number[] {
    return Array.from(text, (_, glyph) => Math.round(glyph * ADVANCE_PX));
}

function barColumns(pens: readonly number[]): number[] {
    return pens.flatMap(pen => Array.from({length: BAR_INK_WIDTH_PX}, (_, offset) => pen + offset));
}

function label(value: string, foreground: TextColor = TextColor.YELLOW): UiText {
    return Object.assign(new UiText(), {text: value, foreground});
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function render(build: (entityManager: EntityManager) => void, defaultForeground: TextColor = TextColor.DEFAULT): Rendered {
    const presenter = new MemoryPixelPresenter(SIZE);
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
    world.resources.insert(new HostGlyphSource(new PixelFontGlyphSource(), new BarGlyphCanvas(new Map([["a", A_ADVANCE_PER_EM]])).create));
    installUiFontText(world, {family: "Fake Sans", sizeRows: SIZE_ROWS, defaultForeground});
    world.entityManager.createEntity("camera", [new Camera()]);
    build(world.entityManager);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, framebuffer: world.resources.get(PixelFramebuffer)};
}

describe("font text on the pixels backend", () => {
    test("each glyph sits at its accumulated pen rounded to a device pixel, not at a sum of rounded advances", () => {
        const {frame} = render(em => em.createEntity("label", [label(SIX_GLYPHS)]));
        expect(pensPx(SIX_GLYPHS)).not.toEqual(Array.from(SIX_GLYPHS, (_, glyph) => glyph * Math.round(ADVANCE_PX)));
        expect(litColumns(frame, INK_ROW_PX)).toEqual(barColumns(pensPx(SIX_GLYPHS)));
    });

    test("the baseline is centred in the row from the font box, so the ink ends on it", () => {
        const {frame} = render(em => em.createEntity("label", [label(SIX_GLYPHS)]));
        expect(litRows(frame, FIRST_ROW_X)).toEqual(Array.from({length: BASELINE_PX - INK_TOP_PX}, (_, row) => INK_TOP_PX + row));
    });

    test("glyphs are cut by the command's clip", () => {
        const {frame} = render(em => {
            const panel = em.createEntity("panel", [Object.assign(new UiLayout(), {clip: true, align: "start"}), Object.assign(new UiSize(), {widthMode: "fixed", width: CLIP_WIDTH_UNITS})]);
            attach(em, panel, [em.createEntity("label", [label(SIX_GLYPHS), Object.assign(new UiSize(), {widthMode: "fixed", width: WIDE_UNITS})])]);
        });
        const clipRightPx = CLIP_WIDTH_UNITS * UNIT_WIDTH_PX;
        const columns = litColumns(frame, INK_ROW_PX);
        expect(columns).toEqual(barColumns(pensPx(SIX_GLYPHS)).filter(column => column < clipRightPx));
        expect(columns.some(column => column === clipRightPx - 1)).toBe(true);
    });

    test("text in the default colour takes the default foreground set with the font, explicit colours keep theirs", () => {
        const defaulted = render(em => em.createEntity("label", [label(SIX_GLYPHS, TextColor.DEFAULT)]), TextColor.packedRgb(LOOK_DEFAULT_RGB)).frame;
        const explicit = render(em => em.createEntity("label", [label(SIX_GLYPHS)]), TextColor.packedRgb(LOOK_DEFAULT_RGB)).frame;
        expect(rgbAt(defaulted, pensPx(SIX_GLYPHS)[0], INK_ROW_PX)).toBe(LOOK_DEFAULT_RGB);
        expect(litColumns(explicit, INK_ROW_PX)).toEqual(barColumns(pensPx(SIX_GLYPHS)));
    });

    test("marks the tiles it draws so the gpu overlay uploads them", () => {
        const {framebuffer} = render(em => em.createEntity("label", [label(SIX_GLYPHS)]));
        const tiles = framebuffer.drawnTiles;
        const lastInkColumn = pensPx(SIX_GLYPHS)[SIX_GLYPHS.length - 1] + BAR_INK_WIDTH_PX - 1;
        const drawnTileColumns = Math.floor(lastInkColumn / DRAWN_TILE_SIZE_PX) + 1;
        expect(drawnTileColumns).toBeGreaterThan(1);
        expect(Array.from(tiles.drawn)).toEqual(Array.from({length: tiles.columns * tiles.rows}, (_, tile) => tile < drawnTileColumns ? DRAWN : NOT_DRAWN));
    });
});
