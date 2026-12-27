import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {FULL_COVERAGE} from "../../engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {
    UI_DRAG_DROP_SYSTEMS, UI_GLYPH_SOURCES, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_TREE_VIEW_SYSTEMS,
    UiDisplaySettings, UiDraggable, UiDropTarget, UiLayout, UiOffset, UiTreeSources, UiTreeTheme, UiTreeView,
} from "../../engine/ui";
import type {UiBorderStyle} from "../../engine/ui/layout/flexStyle";
import {DROP_LINE_THICKNESS_UNITS} from "../../engine/ui/input/uiDropIndicatorDrawer";
import {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {attachChildren, fixedSize, focusOn, pointerAt, scaled, stepWith} from "../../engine/testing/uiTestRig";
import {colouredText, createClippedField, createTextPanel, filled, NestedTreeSource, offsetBy} from "../../engine/testing/uiWidgetScenes";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "./pixelPacking";
import {PixelRenderSettings} from "./pixelRenderSettings";
import {boundsOf, pixelPicture, rgbAt, rgbsIn, showsFontGlyph, tileMarksOf} from "./testing/pixelFrames";
import {PixelScene} from "./testing/pixelScene";

const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const FRAME_WIDTH_PX = 240, FRAME_HEIGHT_PX = 160;
const SCALED = 1.5;
const SCALED_UNIT_WIDTH_PX = 12, SCALED_UNIT_HEIGHT_PX = 24;
const PANEL_COLUMNS = 10, PANEL_ROWS = 6;
const BLACK = Color.hex("#000000");

function rgbOf(color: TextColor): Color {
    return resolveTextColorRgb(color, BLACK);
}

const BLUE = rgbOf(TextColor.BLUE), RED = rgbOf(TextColor.RED), YELLOW = rgbOf(TextColor.YELLOW), GREEN = rgbOf(TextColor.GREEN), LINE = rgbOf(TextColor.BRIGHT_WHITE);

class SolidGlyphSource implements GlyphSource {
    public readonly requests: (readonly number[])[] = [];

    public coverage(...request: readonly [codePoint: number, widthPx: number, heightPx: number]): Uint8Array {
        this.requests.push(request);
        return new Uint8Array(request[1] * request[2]).fill(FULL_COVERAGE);
    }
}

function panelScene(border: UiBorderStyle = "single", scale: number = 1, cornerRadius: number = 0): PixelScene {
    const scene = new PixelScene();
    createTextPanel(scene.entityManager, {border, cornerRadius}, scale);
    scene.settle();
    return scene;
}

describe("UiPixelPassSystem", () => {
    test("a lone label anchored to a corner or the middle draws in that place of the frame at every display scale", () => {
        const label = "FPS 60";
        for (const [scale, unitWidthPx, unitHeightPx] of [[1, UNIT_WIDTH_PX, UNIT_HEIGHT_PX], [SCALED, SCALED_UNIT_WIDTH_PX, SCALED_UNIT_HEIGHT_PX]]) {
            const widthPx = label.length * unitWidthPx;
            for (const [anchorX, anchorY] of [[0, 0], [1, 0], [0, 1], [1, 1], [0.5, 0.5]]) {
                const scene = new PixelScene();
                scene.world.resources.insert(new HostGlyphSource(new SolidGlyphSource()));
                scene.world.resources.insert(Object.assign(new UiDisplaySettings(), {scale, glyphSource: UI_GLYPH_SOURCES.host}));
                scene.entityManager.createEntity("fps", [colouredText(label, TextColor.RED), Object.assign(new UiOffset(), {anchorX, anchorY})]);
                const left = anchorX * (FRAME_WIDTH_PX - widthPx), top = anchorY * (FRAME_HEIGHT_PX - unitHeightPx);
                expect(boundsOf(scene.settle(), RED)).toEqual({left, top, right: left + widthPx, bottom: top + unitHeightPx, pixels: widthPx * unitHeightPx});
            }
        }
    });

    test("at scale 1 a UI unit is one 8x16 screen unit, glyphs are the font's pixels over the box colour, clipped at the panel's border, and every pixel drawn lies in a marked tile", () => {
        const scene = panelScene(), frame = scene.frame();
        expect([showsFontGlyph(frame, "H", 1, 1, YELLOW, BLUE), showsFontGlyph(frame, "o", 5, 1, YELLOW, BLUE), showsFontGlyph(frame, "…", 8, 3, rgbOf(TextColor.CYAN), BLUE)]).toEqual([true, true, true]);
        expect(showsFontGlyph(frame, "7", 8, 4, RED, BLUE)).toBe(true);
        const right = PANEL_COLUMNS * UNIT_WIDTH_PX, bottom = PANEL_ROWS * UNIT_HEIGHT_PX;
        expect(rgbsIn(frame, right - UNIT_WIDTH_PX, 0, right, bottom)).toEqual(new Set([BLUE, LINE]));
        expect([rgbsIn(frame, right, 0, FRAME_WIDTH_PX, FRAME_HEIGHT_PX), rgbsIn(frame, 0, bottom, right, FRAME_HEIGHT_PX)]).toEqual([new Set([BLACK]), new Set([BLACK])]);
        expect(tileMarksOf(scene.framebuffer, BLACK).unmarkedDrawnPixels).toBe(0);
        expect(scene.framebuffer.drawnTiles.drawn.at(-1)).toBe(0);
    });

    test("a border is centred in its edge units, one line, two lines or one twice as wide, and a corner radius rounds the fill and each line along concentric arcs", () => {
        const symbols = new Map([[BLACK, " "], [BLUE, "."], [LINE, "#"]]);
        const corners = (cornerRadius: number): string[] => {
            const pictures = (["single", "double", "thick"] as const).map(border => {
                const frame = panelScene(border, 1, cornerRadius).frame();
                const topLeft = pixelPicture(frame, 0, 0, 12, 12, symbols);
                const bottomRight = pixelPicture(frame, PANEL_COLUMNS * UNIT_WIDTH_PX - 12, PANEL_ROWS * UNIT_HEIGHT_PX - 12, 12, 12, symbols);
                expect(bottomRight.map(row => [...row].reverse().join("")).reverse()).toEqual(topLeft);
                return topLeft;
            });
            return pictures[0].map((_, y) => pictures.map(picture => picture[y]).join("|"));
        };
        expect(corners(0)).toEqual([
            "............|............|............",
            "............|............|............",
            "............|............|............",
            "............|............|............",
            "............|............|............",
            "............|............|............",
            "............|..##########|............",
            "...#########|..#.........|...#########",
            "...#........|..#.........|...#########",
            "...#........|..#..#######|...##.......",
            "...#........|..#..#......|...##.......",
            "...#........|..#..#......|...##.......",
        ]);
        expect(corners(1)).toEqual([
            "     .......|     .......|     .......",
            "   .........|   .........|   .........",
            "  ..........|  ..........|  ..........",
            " ...........| ...........| ...........",
            " ...........| ...........| ...........",
            "............|............|............",
            "............|......######|............",
            "......######|....##......|......######",
            "....##......|...#........|....########",
            "....#.......|...#..######|....##......",
            "...#........|..#..##.....|...##.......",
            "...#........|..#..#......|...##.......",
        ]);
    });

    test("at scale 1.5 a UI unit is 12x24 px, glyphs are antialiased and nothing is written outside the clip", () => {
        const frame = panelScene("single", SCALED).frame();
        const right = PANEL_COLUMNS * SCALED_UNIT_WIDTH_PX, bottom = PANEL_ROWS * SCALED_UNIT_HEIGHT_PX;
        const glyphColours = rgbsIn(frame, SCALED_UNIT_WIDTH_PX, SCALED_UNIT_HEIGHT_PX, 6 * SCALED_UNIT_WIDTH_PX, 2 * SCALED_UNIT_HEIGHT_PX);
        expect([glyphColours.has(YELLOW), glyphColours.has(BLUE), glyphColours.size > 2]).toEqual([true, true, true]);
        expect(rgbsIn(frame, right - SCALED_UNIT_WIDTH_PX, 0, right, bottom)).toEqual(new Set([BLUE, LINE]));
        expect(rgbsIn(frame, right, 0, FRAME_WIDTH_PX, FRAME_HEIGHT_PX)).toEqual(new Set([BLACK]));
    });

    test("a requested scale snaps to whole pixels per unit, and again when pixelsPerScreenUnitX changes", () => {
        const scene = new PixelScene(), settings = scene.world.resources.insert(new PixelRenderSettings());
        scene.entityManager.createEntity("root", [scaled(1.4), colouredText("A", TextColor.RED)]);
        scene.settle();
        const {slotScales} = scene.world.resources.get(UiDrawList);
        expect([...slotScales]).toEqual([11 / 8]);
        settings.pixelsPerScreenUnitX = 5;
        scene.world.step();
        expect([...scene.world.resources.get(UiDrawList).slotScales]).toEqual([7 / 5]);
    });

    test("a scaled subtree fills the place its parent gives it and draws its children in the snapped scale's whole-pixel units", () => {
        const scene = new PixelScene(), em = scene.entityManager;
        const panel = em.createEntity("panel", [offsetBy(2, 2), fixedSize(10, 6), filled(TextColor.BLUE), scaled(0.5)]);
        attachChildren(em, panel, [em.createEntity("inner", [offsetBy(3, 3), fixedSize(2, 2), filled(TextColor.RED)])]);
        attachChildren(em, em.createEntity("root", [new UiLayout()]), [panel]);
        const frame = scene.settle();
        expect(boundsOf(frame, RED)).toEqual({left: 28, top: 56, right: 36, bottom: 72, pixels: 8 * 16});
        expect(boundsOf(frame, BLUE)).toEqual({left: 16, top: 32, right: 96, bottom: 128, pixels: 80 * 96 - 8 * 16});
    });

    test("on a transparent overlay antialiased text keeps its colour and blends its alpha", () => {
        const scene = new PixelScene({overlaysScene: true});
        scene.entityManager.createEntity("root", [scaled(SCALED), colouredText("A", TextColor.RED)]);
        const frame = scene.settle();
        const alphas = new Set<number>();
        for (let pixel = 0; pixel < FRAME_WIDTH_PX * FRAME_HEIGHT_PX; pixel++) {
            const alpha = frame.rgba[pixel * RGBA_BYTES_PER_PIXEL + 3];
            alphas.add(alpha);
            if (alpha !== TRANSPARENT_ALPHA) expect(rgbAt(frame, pixel % FRAME_WIDTH_PX, Math.floor(pixel / FRAME_WIDTH_PX))).toBe(RED);
        }
        expect([alphas.has(OPAQUE_ALPHA), alphas.size > 2]).toEqual([true, true]);
    });

    test("removing the last root clears the UI in the next frame", () => {
        const scene = new PixelScene(), root = scene.entityManager.createEntity("root", [filled(TextColor.BLUE)]);
        expect(boundsOf(scene.settle(), BLUE).pixels).toBeGreaterThan(0);
        scene.entityManager.destroyEntity(root);
        scene.world.step();
        expect(boundsOf(scene.frame(), BLUE).pixels).toBe(0);
    });

    test("a focused field's caret is a one-pixel bar of full glyph height at its column's left edge, in a tile marked drawn, unless its clip leaves it out", () => {
        const caretIn = (clipColumns: number): PixelScene => {
            const scene = new PixelScene({systems: UI_INPUT_SYSTEMS});
            focusOn(scene.world, createClippedField(scene.entityManager, {text: "ab", foreground: TextColor.RED, caretColor: TextColor.BRIGHT_YELLOW}, clipColumns));
            scene.settle();
            return scene;
        };
        const caretRgb = rgbOf(TextColor.BRIGHT_YELLOW), shown = caretIn(6), caretLeft = 2 * UNIT_WIDTH_PX;
        expect(boundsOf(shown.frame(), caretRgb)).toEqual({left: caretLeft, top: 0, right: caretLeft + 1, bottom: UNIT_HEIGHT_PX, pixels: UNIT_HEIGHT_PX});
        expect([showsFontGlyph(shown.frame(), "b", 1, 0, RED, BLACK), tileMarksOf(shown.framebuffer, BLACK).unmarkedDrawnPixels]).toEqual([true, 0]);
        expect(rgbsIn(caretIn(2).frame(), caretLeft, 0, FRAME_WIDTH_PX, FRAME_HEIGHT_PX)).toEqual(new Set([BLACK]));
    });

    test("the host's glyphs draw only when the settings ask for them and the host has them, at the root's glyph size, and changing the settings switches on the next frame", () => {
        const showsPixelFont = (frame: PixelFrame) => showsFontGlyph(frame, "A", 0, 0, RED, BLACK);
        for (const [glyphSource, hasHostGlyphs, drawsHostGlyphs] of [
            [undefined, true, false],
            [UI_GLYPH_SOURCES.pixelFont, true, false],
            [UI_GLYPH_SOURCES.host, false, false],
            [UI_GLYPH_SOURCES.host, true, true],
        ] as const) {
            const scene = new PixelScene(), host = new SolidGlyphSource(), {resources} = scene.world;
            if (hasHostGlyphs) resources.insert(new HostGlyphSource(host));
            const settings = Object.assign(new UiDisplaySettings(), {glyphSource});
            if (glyphSource !== undefined) resources.insert(settings);
            const scale = drawsHostGlyphs ? SCALED : 1;
            scene.entityManager.createEntity("root", [scaled(scale), colouredText("A", TextColor.RED)]);
            const frame = scene.settle();
            expect(showsPixelFont(frame)).toBe(!drawsHostGlyphs);
            if (!drawsHostGlyphs) {
                expect(host.requests).toEqual([]);
                continue;
            }
            expect(rgbsIn(frame, 0, 0, SCALED_UNIT_WIDTH_PX, SCALED_UNIT_HEIGHT_PX)).toEqual(new Set([RED]));
            expect(host.requests[0]).toEqual(["A".codePointAt(0)!, SCALED_UNIT_WIDTH_PX, SCALED_UNIT_HEIGHT_PX]);
            settings.glyphSource = UI_GLYPH_SOURCES.pixelFont;
            scene.world.step();
            expect(rgbsIn(scene.frame(), 0, 0, SCALED_UNIT_WIDTH_PX, SCALED_UNIT_HEIGHT_PX).has(BLACK)).toBe(true);
        }
    });

    test("a drop onto a row paints its whole label area, and a drop before it draws a thin line along the area's top edge", () => {
        const treeColumns = 16, childRow = 1, leafRow = 2, dragged = Object.assign(new UiDraggable(), {kind: "node"});
        const scene = new PixelScene({systems: [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS]}), {resources} = scene.world;
        resources.getOrCreate(UiTreeSources).add(new NestedTreeSource());
        resources.insert(Object.assign(new UiTreeTheme(), {dropOntoBackground: TextColor.GREEN, dropLineColor: TextColor.RED}));
        scene.entityManager.createEntity("tree", [new UiTreeView(), fixedSize(treeColumns, 5), dragged, Object.assign(new UiDropTarget(), {accepts: ["node"]})]);
        scene.settle();
        stepWith(scene.world, [pointerAt("pointerMove", 8, 3.5), pointerAt("pointerDown", 8, 3.5)]);
        const hoveredAt = (y: number): PixelFrame => {
            stepWith(scene.world, [pointerAt("pointerMove", 8, y)]);
            return scene.settle();
        };
        const edgesAt = (y: number, rgb: Color): number[] => {
            const {left, top, right, bottom} = boundsOf(hoveredAt(y), rgb);
            return [left, top, right, bottom];
        };
        const right = (treeColumns - 1) * UNIT_WIDTH_PX, lineTop = childRow * UNIT_HEIGHT_PX;
        expect(edgesAt(leafRow + 0.5, GREEN)).toEqual([7 * UNIT_WIDTH_PX, leafRow * UNIT_HEIGHT_PX, right, (leafRow + 1) * UNIT_HEIGHT_PX]);
        expect(edgesAt(childRow + 0.1, RED)).toEqual([5 * UNIT_WIDTH_PX, lineTop, right, lineTop + DROP_LINE_THICKNESS_UNITS * UNIT_HEIGHT_PX]);
    });
});
