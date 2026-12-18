import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createSystems} from "../../engine/core/createSystems";
import {System, Unchanged} from "../../engine/core";
import {World} from "../../engine/core/world";
import type {Component, Entity, EntityManager} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../engine/rendering/textColorPalette";
import {ASCII_PIXEL_FONT} from "../../engine/rendering/text/asciiPixelFont";
import {isGlyphColumnLit} from "../../engine/rendering/text/pixelFont";
import {FULL_COVERAGE} from "../../engine/rendering/text/glyphSource";
import type {GlyphSource} from "../../engine/rendering/text/glyphSource";
import {HostGlyphSource} from "../../engine/rendering/text/hostGlyphSource";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import type {UiBorderStyle, UiTextAlign, UiTextOverflow} from "../../engine/ui/layout/flexStyle";
import {UiBox} from "../../engine/ui/node/uiBox";
import {UI_GLYPH_SOURCES, UiDisplaySettings} from "../../engine/ui/node/uiDisplaySettings";
import type {UiGlyphSourceKind} from "../../engine/ui/node/uiDisplaySettings";
import {UiDrawList} from "../../engine/ui/node/uiDrawList";
import {UiLayout} from "../../engine/ui/node/uiLayout";
import {UiOffset} from "../../engine/ui/node/uiOffset";
import {UiScale} from "../../engine/ui/node/uiScale";
import {UiScaleSnapping} from "../../engine/ui/node/uiScaleSnapping";
import {UiScroll} from "../../engine/ui/node/uiScroll";
import {UiSize} from "../../engine/ui/node/uiSize";
import {UiText} from "../../engine/ui/node/uiText";
import {UiTextField} from "../../engine/ui/textField/uiTextField";
import {UiFocus} from "../../engine/ui/input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../../engine/ui/input/uiInputSystems";
import {UiButton} from "../../engine/ui/controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../../engine/ui/controls/uiButtonSystems";
import {UiButtonTheme} from "../../engine/ui/controls/uiButtonTheme";
import {UiToggle} from "../../engine/ui/controls/uiToggle";
import type {UiToggleLookChoice} from "../../engine/ui/controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../../engine/ui/controls/uiToggleSystems";
import {UiToggleTheme} from "../../engine/ui/controls/uiToggleTheme";
import {UiSlider} from "../../engine/ui/controls/uiSlider";
import {UI_SLIDER_SYSTEMS} from "../../engine/ui/controls/uiSliderSystems";
import {UiSliderTheme} from "../../engine/ui/controls/uiSliderTheme";
import {UiModal} from "../../engine/ui/popup/uiModal";
import {UI_MODAL_SYSTEMS} from "../../engine/ui/popup/uiModalSystems";
import {builtInUiModalTheme, UiModalTheme} from "../../engine/ui/popup/uiModalTheme";
import {UI_POPUP_SYSTEMS} from "../../engine/ui/popup/uiPopupSystems";
import {UiTooltip} from "../../engine/ui/popup/uiTooltip";
import {UI_TOOLTIP_SYSTEMS} from "../../engine/ui/popup/uiTooltipSystems";
import {builtInUiTooltipTheme, UiTooltipTheme} from "../../engine/ui/popup/uiTooltipTheme";
import {UiList} from "../../engine/ui/list/uiList";
import {UiListRow} from "../../engine/ui/list/uiListRow";
import {selectListRows} from "../../engine/ui/list/uiListSelecting";
import {UI_LIST_SYSTEMS} from "../../engine/ui/list/uiListSystems";
import {builtInUiListTheme, UiListTheme} from "../../engine/ui/list/uiListTheme";
import {UiTreeSources} from "../../engine/ui/list/uiTreeSources";
import type {UiTreeSource} from "../../engine/ui/list/uiTreeSources";
import {UiTreeTheme} from "../../engine/ui/list/uiTreeTheme";
import {UiTreeView} from "../../engine/ui/list/uiTreeView";
import type {UiTreeKey} from "../../engine/ui/list/uiTreeView";
import {setTreeNodeExpanded} from "../../engine/ui/list/uiTreeNodes";
import {TREE_COLLAPSED_GLYPH, TREE_EXPANDED_GLYPH} from "../../engine/ui/list/uiTreeRowDrawer";
import {UI_TREE_VIEW_SYSTEMS} from "../../engine/ui/list/uiTreeViewSystems";
import {UiDraggable} from "../../engine/ui/input/uiDraggable";
import {UiDropTarget} from "../../engine/ui/input/uiDropTarget";
import {UI_DRAG_DROP_SYSTEMS} from "../../engine/ui/input/uiDragDropSystems";
import {DROP_LINE_THICKNESS_UNITS} from "../../engine/ui/input/uiDropIndicatorDrawer";
import {PointerButton} from "../../engine/input/pointerButton";
import type {InputEvent} from "../../engine/input/inputEvent";
import {Input} from "../../engine/input/input";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import {MemoryPixelPresenter} from "./memoryPixelPresenter";
import {RGBA_BYTES_PER_PIXEL} from "./pixelFrame";
import type {PixelFrame} from "./pixelFrame";
import {PixelFramebuffer} from "./pixelFramebuffer";
import {OPAQUE_ALPHA, TRANSPARENT_ALPHA} from "./pixelPacking";
import {DRAWN_TILE_SIZE_PX} from "./pixelDrawnTiles";
import {installPixelsBackend} from "./pixelsBackend";
import {PIXELS_UI_PASSES} from "./pixelsUiPasses";
import {PixelRenderSettings} from "./pixelRenderSettings";

const SIZE = {widthPx: 240, heightPx: 160};
const UNIT_WIDTH_PX = 8, UNIT_HEIGHT_PX = 16;
const PANEL_WIDTH = 10;
const PANEL_HEIGHT = 6;
const BORDER_COLUMNS = 2;
const CONTENT_WIDTH = PANEL_WIDTH - BORDER_COLUMNS;
const SETTLE_STEPS = 3;
const SCALED = 1.5;
const SCALED_UNIT_WIDTH_PX = 12, SCALED_UNIT_HEIGHT_PX = 24;
const UNSNAPPED_SCALE = 1.4;
const SNAPPED_UNIT_WIDTH_PX = 11;
const PIXELS_PER_SCREEN_UNIT_X = 8;
const SMALLER_PIXELS_PER_SCREEN_UNIT_X = 5;
const SMALLER_SNAPPED_UNIT_WIDTH_PX = 7;
const HALF_SCALE = 0.5;
const HALF_UNIT_WIDTH_PX = 4, HALF_UNIT_HEIGHT_PX = 8;
const PANEL_OFFSET_UNITS = 2;
const INNER_OFFSET_UNITS = 3;
const INNER_SIZE_UNITS = 2;
const WIDE_TEXT_ROW = 4;
const ELLIPSIS_ROW = 3;
const LAST_HELLO_COLUMN = 5;
const PROBE_PX = 40;
const RED_SHIFT = 16, GREEN_SHIFT = 8;
const ALPHA_BYTE = 3;
const DRAWN = 1;

const BACKGROUND_RGB = 0x000000;
const BLUE_RGB = resolveTextColorRgb(TextColor.BLUE, BACKGROUND_RGB);
const YELLOW_RGB = resolveTextColorRgb(TextColor.YELLOW, BACKGROUND_RGB);
const CYAN_RGB = resolveTextColorRgb(TextColor.CYAN, BACKGROUND_RGB);
const RED_RGB = resolveTextColorRgb(TextColor.RED, BACKGROUND_RGB);
const BORDER_RGB = resolveTextColorRgb(TextColor.BRIGHT_WHITE, BACKGROUND_RGB);
const THUMB_RGB = resolveTextColorRgb(TextColor.WHITE, BACKGROUND_RGB);
const TRACK_RGB = resolveTextColorRgb(TextColor.BRIGHT_BLACK, BACKGROUND_RGB);
const CARET_RGB = resolveTextColorRgb(TextColor.BRIGHT_YELLOW, BACKGROUND_RGB);
const FIELD_TEXT = "ab";
const FIELD_WIDTH = 6;
const NARROW_PANEL_WIDTH = 2;
const FOCUSED = true;
const UNFOCUSED = false;
const WITH_HOST_GLYPHS = true;
const WITHOUT_HOST_GLYPHS = false;
const NO_DISPLAY_SETTINGS = undefined;
const LABEL = "FPS 60";
const START = 0;
const CENTER = 0.5;
const END = 1;
const UNSCALED = 1;
const SQUARE_CORNERS = 0;
const ROUNDED_CORNERS = 1;

interface AnchorCase {
    readonly name: string;
    readonly x: number;
    readonly y: number;
}

interface ScaleCase {
    readonly scale: number;
    readonly unitWidthPx: number;
    readonly unitHeightPx: number;
}

interface PixelBounds {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly pixels: number;
}

const ANCHORS: readonly AnchorCase[] = [
    {name: "top-left", x: START, y: START},
    {name: "top-right", x: END, y: START},
    {name: "bottom-left", x: START, y: END},
    {name: "bottom-right", x: END, y: END},
    {name: "middle-center", x: CENTER, y: CENTER},
];

const SCALES: readonly ScaleCase[] = [
    {scale: UNSCALED, unitWidthPx: UNIT_WIDTH_PX, unitHeightPx: UNIT_HEIGHT_PX},
    {scale: SCALED, unitWidthPx: SCALED_UNIT_WIDTH_PX, unitHeightPx: SCALED_UNIT_HEIGHT_PX},
];

interface GlyphRequest {
    readonly codePoint: number;
    readonly widthPx: number;
    readonly heightPx: number;
}

class SolidGlyphSource implements GlyphSource {
    public readonly requests: GlyphRequest[] = [];

    public coverage(codePoint: number, widthPx: number, heightPx: number): Uint8Array {
        this.requests.push({codePoint, widthPx, heightPx});
        return new Uint8Array(widthPx * heightPx).fill(FULL_COVERAGE);
    }
}

interface Rendered {
    readonly frame: PixelFrame;
    readonly world: World;
}

function rgbAt(frame: PixelFrame, x: number, y: number): number {
    const i = (y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function alphaAt(frame: PixelFrame, x: number, y: number): number {
    return frame.rgba[(y * frame.widthPx + x) * RGBA_BYTES_PER_PIXEL + ALPHA_BYTE];
}

function glyphMatchesFont(frame: PixelFrame, character: string, left: number, top: number, litRgb: number, unlitRgb: number): boolean {
    const codePoint = character.codePointAt(0)!;
    for (let row = 0; row < UNIT_HEIGHT_PX; row++) {
        const bits = ASCII_PIXEL_FONT.glyphRowBits(codePoint, row);
        for (let column = 0; column < UNIT_WIDTH_PX; column++) {
            const expected = isGlyphColumnLit(bits, column) ? litRgb : unlitRgb;
            if (rgbAt(frame, left + column, top + row) !== expected) return false;
        }
    }
    return true;
}

function rgbsIn(frame: PixelFrame, left: number, top: number, right: number, bottom: number): Set<number> {
    const colours = new Set<number>();
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) colours.add(rgbAt(frame, x, y));
    return colours;
}

function text(value: string, foreground: TextColor, alignX: UiTextAlign = "start", overflow: UiTextOverflow = "clip"): UiText {
    const component = new UiText();
    component.text = value;
    component.foreground = foreground;
    component.alignX = alignX;
    component.overflow = overflow;
    return component;
}

function fixedWidth(width: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = width;
    return size;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function uiScale(scale: number): UiScale {
    const component = new UiScale();
    component.scale = scale;
    return component;
}

function pinTerminalLookThemes(world: World): void {
    for (const theme of [new UiButtonTheme(), new UiToggleTheme(), new UiSliderTheme(), new UiModalTheme(), new UiTooltipTheme(), new UiListTheme()]) world.resources.insert(theme);
}

function render(build: (entityManager: EntityManager, world: World) => void, overlaysScene: boolean = false): Rendered {
    const presenter = Object.assign(new MemoryPixelPresenter(SIZE), {overlaysScene});
    const world = new World({platform: new MemoryPlatform()});
    installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
    pinTerminalLookThemes(world);
    world.entityManager.createEntity("camera", [new Camera()]);
    build(world.entityManager, world);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, world};
}

function renderPanel(border: UiBorderStyle = "single", scale: number = 1, cornerRadius: number = SQUARE_CORNERS): Rendered {
    return render(em => {
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        const root = em.createEntity("root", [uiScale(scale), rootLayout]);
        const panelLayout = new UiLayout();
        panelLayout.align = "start";
        panelLayout.clip = true;
        const box = new UiBox();
        box.background = TextColor.BLUE;
        box.border = border;
        box.borderColor = TextColor.BRIGHT_WHITE;
        box.cornerRadius = cornerRadius;
        const panel = em.createEntity("panel", [panelLayout, fixedWidth(PANEL_WIDTH), box]);
        attach(em, root, [panel]);
        attach(em, panel, [
            em.createEntity("hello", [text("Hello", TextColor.YELLOW)]),
            em.createEntity("centred", [text("ab", TextColor.GREEN, "center"), fixedWidth(CONTENT_WIDTH)]),
            em.createEntity("ellipsis", [text("abcdefghijkl", TextColor.CYAN, "start", "ellipsis"), fixedWidth(CONTENT_WIDTH)]),
            em.createEntity("wide", [text("0123456789ABCDEF", TextColor.RED)]),
        ]);
    });
}

function renderAnchoredLabel(anchor: AnchorCase, displayScale: number): PixelFrame {
    return render((em, world) => {
        world.resources.insert(new HostGlyphSource(new SolidGlyphSource()));
        world.resources.insert(Object.assign(new UiDisplaySettings(), {scale: displayScale, glyphSource: UI_GLYPH_SOURCES.host}));
        em.createEntity("fps", [text(LABEL, TextColor.RED), Object.assign(new UiOffset(), {anchorX: anchor.x, anchorY: anchor.y})]);
    }).frame;
}

function boundsOf(frame: PixelFrame, rgb: number): PixelBounds {
    let left = frame.widthPx, top = frame.heightPx, right = 0, bottom = 0, pixels = 0;
    for (let y = 0; y < frame.heightPx; y++) {
        for (let x = 0; x < frame.widthPx; x++) {
            if (rgbAt(frame, x, y) !== rgb) continue;
            left = Math.min(left, x);
            top = Math.min(top, y);
            right = Math.max(right, x + 1);
            bottom = Math.max(bottom, y + 1);
            pixels++;
        }
    }
    return {left, top, right, bottom, pixels};
}

function labelBoundsAt(anchor: AnchorCase, {unitWidthPx, unitHeightPx}: ScaleCase): PixelBounds {
    const widthPx = LABEL.length * unitWidthPx;
    const left = Math.round(anchor.x * (SIZE.widthPx - widthPx)), top = Math.round(anchor.y * (SIZE.heightPx - unitHeightPx));
    return {left, top, right: left + widthPx, bottom: top + unitHeightPx, pixels: widthPx * unitHeightPx};
}

describe("UiPixelPassSystem root placement", () => {
    for (const anchor of ANCHORS) {
        for (const scaleCase of SCALES) {
            test(`a lone ${LABEL} root anchored ${anchor.name} draws in that place of the frame at display scale ${scaleCase.scale}`, () => {
                expect(boundsOf(renderAnchoredLabel(anchor, scaleCase.scale), RED_RGB)).toEqual(labelBoundsAt(anchor, scaleCase));
            });
        }
    }
});

describe("UiPixelPassSystem", () => {
    test("at scale 1 a UI unit is one 8x16 screen unit and glyphs are the font's pixels over the box colour", () => {
        const {frame} = renderPanel();
        expect(glyphMatchesFont(frame, "H", UNIT_WIDTH_PX, UNIT_HEIGHT_PX, YELLOW_RGB, BLUE_RGB)).toBe(true);
        expect(glyphMatchesFont(frame, "o", LAST_HELLO_COLUMN * UNIT_WIDTH_PX, UNIT_HEIGHT_PX, YELLOW_RGB, BLUE_RGB)).toBe(true);
        expect(glyphMatchesFont(frame, "…", CONTENT_WIDTH * UNIT_WIDTH_PX, ELLIPSIS_ROW * UNIT_HEIGHT_PX, CYAN_RGB, BLUE_RGB)).toBe(true);
    });

    test("a single border is a one-pixel line centred in each edge unit", () => {
        const {frame} = renderPanel();
        const lineX = 3, lineY = 7;
        const right = PANEL_WIDTH * UNIT_WIDTH_PX - lineX - 1, bottom = PANEL_HEIGHT * UNIT_HEIGHT_PX - lineY - 1;
        expect([rgbAt(frame, lineX - 1, PROBE_PX), rgbAt(frame, lineX, PROBE_PX), rgbAt(frame, lineX + 1, PROBE_PX)]).toEqual([BLUE_RGB, BORDER_RGB, BLUE_RGB]);
        expect([rgbAt(frame, right, PROBE_PX), rgbAt(frame, right + 1, PROBE_PX)]).toEqual([BORDER_RGB, BLUE_RGB]);
        expect([rgbAt(frame, PROBE_PX, lineY - 1), rgbAt(frame, PROBE_PX, lineY), rgbAt(frame, PROBE_PX, lineY + 1)]).toEqual([BLUE_RGB, BORDER_RGB, BLUE_RGB]);
        expect([rgbAt(frame, PROBE_PX, bottom), rgbAt(frame, PROBE_PX, bottom + 1)]).toEqual([BORDER_RGB, BLUE_RGB]);
        expect([rgbAt(frame, lineX, lineY), rgbAt(frame, lineX - 1, lineY), rgbAt(frame, lineX, lineY - 1)]).toEqual([BORDER_RGB, BLUE_RGB, BLUE_RGB]);
    });

    test("a double border is two lines, a thick border one line twice as wide", () => {
        const double = renderPanel("double").frame;
        expect([2, 3, 4, 5, 6].map(x => rgbAt(double, x, PROBE_PX))).toEqual([BORDER_RGB, BLUE_RGB, BLUE_RGB, BORDER_RGB, BLUE_RGB]);
        expect([6, 7, 8, 9, 10].map(y => rgbAt(double, PROBE_PX, y))).toEqual([BORDER_RGB, BLUE_RGB, BLUE_RGB, BORDER_RGB, BLUE_RGB]);
        const thick = renderPanel("thick").frame;
        expect([2, 3, 4, 5].map(x => rgbAt(thick, x, PROBE_PX))).toEqual([BLUE_RGB, BORDER_RGB, BORDER_RGB, BLUE_RGB]);
    });

    test("a one-unit corner radius rounds the fill by one unit width and the single border along a concentric arc", () => {
        const {frame} = renderPanel("single", UNSCALED, ROUNDED_CORNERS);
        const right = PANEL_WIDTH * UNIT_WIDTH_PX - 1, bottom = PANEL_HEIGHT * UNIT_HEIGHT_PX - 1;
        const lineX = 3, lineY = 7;
        expect([0, 4, 5].map(x => rgbAt(frame, x, 0) === BLUE_RGB)).toEqual([false, false, true]);
        expect([rgbAt(frame, right, bottom) === BLUE_RGB, rgbAt(frame, right - 5, bottom)]).toEqual([false, BLUE_RGB]);
        expect([rgbAt(frame, 0, UNIT_WIDTH_PX), rgbAt(frame, lineX, lineY), rgbAt(frame, lineX + 3, lineY)]).toEqual([BLUE_RGB, BLUE_RGB, BORDER_RGB]);
        expect([rgbAt(frame, lineX, PROBE_PX), rgbAt(frame, PROBE_PX, lineY), rgbAt(frame, lineX + 1, lineY + 1)]).toEqual([BORDER_RGB, BORDER_RGB, BORDER_RGB]);
        expect([rgbAt(frame, right - lineX, lineY), rgbAt(frame, right - lineX - 3, lineY)]).toEqual([BLUE_RGB, BORDER_RGB]);
    });

    test("double and thick borders round their corners at their own thickness", () => {
        const double = renderPanel("double", UNSCALED, ROUNDED_CORNERS).frame;
        expect([rgbAt(double, 2, 6), rgbAt(double, 2, PROBE_PX), rgbAt(double, PROBE_PX, 6)]).toEqual([BLUE_RGB, BORDER_RGB, BORDER_RGB]);
        const thick = renderPanel("thick", UNSCALED, ROUNDED_CORNERS).frame;
        expect([rgbAt(thick, 3, 7), rgbAt(thick, 3, PROBE_PX), rgbAt(thick, 4, PROBE_PX), rgbAt(thick, PROBE_PX, 8)]).toEqual([BLUE_RGB, BORDER_RGB, BORDER_RGB, BORDER_RGB]);
    });

    test("text wider than its clipping parent stops at the parent's border", () => {
        const {frame} = renderPanel();
        const top = WIDE_TEXT_ROW * UNIT_HEIGHT_PX, bottom = top + UNIT_HEIGHT_PX;
        const clipRight = (PANEL_WIDTH - 1) * UNIT_WIDTH_PX;
        expect(glyphMatchesFont(frame, "7", clipRight - UNIT_WIDTH_PX, top, RED_RGB, BLUE_RGB)).toBe(true);
        expect([...rgbsIn(frame, clipRight, top, PANEL_WIDTH * UNIT_WIDTH_PX, bottom)].sort()).toEqual([BLUE_RGB, BORDER_RGB].sort());
        expect([...rgbsIn(frame, PANEL_WIDTH * UNIT_WIDTH_PX, top, SIZE.widthPx, bottom)]).toEqual([BACKGROUND_RGB]);
    });

    test("every pixel the UI touches lies in a tile marked drawn", () => {
        const {world} = renderPanel();
        const tiles = world.resources.get(PixelFramebuffer).drawnTiles;
        const columns = Math.ceil(PANEL_WIDTH * UNIT_WIDTH_PX / DRAWN_TILE_SIZE_PX), rows = Math.ceil(PANEL_HEIGHT * UNIT_HEIGHT_PX / DRAWN_TILE_SIZE_PX);
        for (let row = 0; row < rows; row++) {
            for (let column = 0; column < columns; column++) expect(tiles.drawn[row * tiles.columns + column]).toBe(DRAWN);
        }
        expect(tiles.drawn[(tiles.rows - 1) * tiles.columns + tiles.columns - 1]).not.toBe(DRAWN);
    });

    test("at scale 1.5 a UI unit is 12x24 px, glyphs are antialiased and nothing is written outside the clip", () => {
        const {frame, world} = renderPanel("single", SCALED);
        expect(world.resources.get(UiScaleSnapping).effectiveScale(SCALED) * PIXELS_PER_SCREEN_UNIT_X).toBe(SCALED_UNIT_WIDTH_PX);
        const helloEnd = (1 + "Hello".length) * SCALED_UNIT_WIDTH_PX;
        const glyphColours = rgbsIn(frame, SCALED_UNIT_WIDTH_PX, SCALED_UNIT_HEIGHT_PX, helloEnd, 2 * SCALED_UNIT_HEIGHT_PX);
        expect(glyphColours.has(YELLOW_RGB)).toBe(true);
        expect(glyphColours.has(BLUE_RGB)).toBe(true);
        expect([...glyphColours].some(rgb => rgb !== YELLOW_RGB && rgb !== BLUE_RGB)).toBe(true);
        const top = WIDE_TEXT_ROW * SCALED_UNIT_HEIGHT_PX, bottom = top + SCALED_UNIT_HEIGHT_PX;
        const clipRight = (PANEL_WIDTH - 1) * SCALED_UNIT_WIDTH_PX, panelRight = PANEL_WIDTH * SCALED_UNIT_WIDTH_PX;
        expect([...rgbsIn(frame, clipRight, top, panelRight, bottom)].sort()).toEqual([BLUE_RGB, BORDER_RGB].sort());
        expect([...rgbsIn(frame, panelRight, 0, SIZE.widthPx, PANEL_HEIGHT * SCALED_UNIT_HEIGHT_PX)]).toEqual([BACKGROUND_RGB]);
    });

    test("a requested scale snaps to whole pixels per unit", () => {
        const {world} = renderPanel("single", UNSNAPPED_SCALE);
        expect(world.resources.get(UiScaleSnapping).effectiveScale(UNSNAPPED_SCALE)).toBe(SNAPPED_UNIT_WIDTH_PX / PIXELS_PER_SCREEN_UNIT_X);
    });

    test("a scaled subtree fills the place its parent gives it and draws its children in the snapped scale's whole-pixel units", () => {
        const placedBox = (x: number, y: number, width: number, height: number, background: TextColor): Component[] =>
            [Object.assign(new UiOffset(), {x, y}), Object.assign(new UiSize(), {widthMode: "fixed", width, heightMode: "fixed", height}), Object.assign(new UiBox(), {background})];
        const {frame} = render(em => {
            const panel = em.createEntity("panel", [...placedBox(PANEL_OFFSET_UNITS, PANEL_OFFSET_UNITS, PANEL_WIDTH, PANEL_HEIGHT, TextColor.BLUE), uiScale(HALF_SCALE)]);
            attach(em, panel, [em.createEntity("inner", placedBox(INNER_OFFSET_UNITS, INNER_OFFSET_UNITS, INNER_SIZE_UNITS, INNER_SIZE_UNITS, TextColor.RED))]);
            attach(em, em.createEntity("root", [new UiLayout()]), [panel]);
        });
        const panelLeft = PANEL_OFFSET_UNITS * UNIT_WIDTH_PX, panelTop = PANEL_OFFSET_UNITS * UNIT_HEIGHT_PX;
        const innerLeft = panelLeft + INNER_OFFSET_UNITS * HALF_UNIT_WIDTH_PX, innerTop = panelTop + INNER_OFFSET_UNITS * HALF_UNIT_HEIGHT_PX;
        const innerRight = innerLeft + INNER_SIZE_UNITS * HALF_UNIT_WIDTH_PX, innerBottom = innerTop + INNER_SIZE_UNITS * HALF_UNIT_HEIGHT_PX;
        expect([...rgbsIn(frame, innerLeft, innerTop, innerRight, innerBottom)]).toEqual([RED_RGB]);
        expect([rgbAt(frame, innerLeft - 1, innerTop), rgbAt(frame, innerRight, innerTop), rgbAt(frame, innerLeft, innerBottom)]).toEqual([BLUE_RGB, BLUE_RGB, BLUE_RGB]);
        const panelRight = panelLeft + PANEL_WIDTH * UNIT_WIDTH_PX, panelBottom = panelTop + PANEL_HEIGHT * UNIT_HEIGHT_PX;
        expect([rgbAt(frame, panelRight - 1, panelBottom - 1), rgbAt(frame, panelRight, panelTop), rgbAt(frame, panelLeft, panelBottom)]).toEqual([BLUE_RGB, BACKGROUND_RGB, BACKGROUND_RGB]);
    });

    test("a changed pixelsPerScreenUnitX snaps the roots again before the next layout", () => {
        const settings = new PixelRenderSettings();
        const {world} = render((em, renderWorld) => {
            renderWorld.resources.insert(settings);
            em.createEntity("root", [uiScale(UNSNAPPED_SCALE), text("A", TextColor.RED)]);
        });
        expect(world.resources.get(UiDrawList).slotScales).toEqual([SNAPPED_UNIT_WIDTH_PX / PIXELS_PER_SCREEN_UNIT_X]);
        settings.pixelsPerScreenUnitX = SMALLER_PIXELS_PER_SCREEN_UNIT_X;
        world.step();
        expect(world.resources.get(UiDrawList).slotScales).toEqual([SMALLER_SNAPPED_UNIT_WIDTH_PX / SMALLER_PIXELS_PER_SCREEN_UNIT_X]);
    });

    test("on a transparent overlay antialiased text keeps its colour and blends its alpha", () => {
        const overlaysScene = true;
        const {frame} = render(em => {
            em.createEntity("root", [uiScale(SCALED), text("A", TextColor.RED)]);
        }, overlaysScene);
        const alphas = new Set<number>();
        for (let y = 0; y < SCALED_UNIT_HEIGHT_PX; y++) {
            for (let x = 0; x < SCALED_UNIT_WIDTH_PX; x++) {
                const alpha = alphaAt(frame, x, y);
                alphas.add(alpha);
                if (alpha !== TRANSPARENT_ALPHA) expect(rgbAt(frame, x, y)).toBe(RED_RGB);
            }
        }
        expect(alphas.has(OPAQUE_ALPHA)).toBe(true);
        expect([...alphas].some(alpha => alpha !== TRANSPARENT_ALPHA && alpha !== OPAQUE_ALPHA)).toBe(true);
    });
    test("removing the last root clears the UI in the next frame", () => {
        let root: Entity | undefined;
        const {world} = render(em => {
            const box = new UiBox();
            box.background = TextColor.BLUE;
            root = em.createEntity("root", [uiScale(1), box]);
        });
        expect(rgbsIn(world.resources.get(PixelFramebuffer).toPixelFrame(), 0, 0, SIZE.widthPx, SIZE.heightPx).has(BLUE_RGB)).toBe(true);
        world.entityManager.destroyEntity(root!);
        world.step();
        expect(rgbsIn(world.resources.get(PixelFramebuffer).toPixelFrame(), 0, 0, SIZE.widthPx, SIZE.heightPx).has(BLUE_RGB)).toBe(false);
    });

    test("an overflowing scroll region fills its thumb and track units in its last column", () => {
        const {frame} = render(em => {
            const rootLayout = new UiLayout();
            rootLayout.align = "start";
            const root = em.createEntity("root", [uiScale(1), rootLayout]);
            const size = fixedWidth(PANEL_WIDTH);
            size.heightMode = "fixed";
            size.height = PANEL_HEIGHT;
            const list = em.createEntity("list", [new UiScroll(), size]);
            attach(em, root, [list]);
            const rows: Entity[] = [];
            for (let i = 0; i < PANEL_HEIGHT * 2; i++) rows.push(em.createEntity(`row${i}`, [text(`item ${i}`, TextColor.YELLOW)]));
            attach(em, list, rows);
        });
        const barLeft = (PANEL_WIDTH - 1) * UNIT_WIDTH_PX, thumbBottom = PANEL_HEIGHT / 2 * UNIT_HEIGHT_PX;
        const barRight = PANEL_WIDTH * UNIT_WIDTH_PX, trackBottom = PANEL_HEIGHT * UNIT_HEIGHT_PX;
        expect([...rgbsIn(frame, barLeft, 0, barRight, thumbBottom)]).toEqual([THUMB_RGB]);
        expect([...rgbsIn(frame, barLeft, thumbBottom, barRight, trackBottom)]).toEqual([TRACK_RGB]);
        expect([...rgbsIn(frame, barLeft - UNIT_WIDTH_PX, 0, barLeft, trackBottom)]).toEqual([BACKGROUND_RGB]);
        expect(glyphMatchesFont(frame, "i", 0, 0, YELLOW_RGB, BACKGROUND_RGB)).toBe(true);
    });

    function renderField(focused: boolean, panelWidth: number = FIELD_WIDTH): Rendered {
        return render((em, world) => {
            createSystems(world, UI_INPUT_SYSTEMS);
            const rootLayout = new UiLayout();
            rootLayout.align = "start";
            const root = em.createEntity("root", [uiScale(1), rootLayout]);
            const panelLayout = new UiLayout();
            panelLayout.align = "start";
            panelLayout.clip = true;
            const panel = em.createEntity("panel", [panelLayout, fixedWidth(panelWidth)]);
            const textField = new UiTextField();
            textField.text = FIELD_TEXT;
            textField.foreground = TextColor.RED;
            textField.caretColor = TextColor.BRIGHT_YELLOW;
            textField.selectOnFocus = false;
            const field = em.createEntity("field", [textField, fixedWidth(FIELD_WIDTH)]);
            attach(em, root, [panel]);
            attach(em, panel, [field]);
            if (focused) world.resources.getOrCreate(UiFocus).focus(field);
        });
    }

    test("a focused field's caret is a one-pixel bar of full glyph height at its column's left edge, in a tile marked drawn", () => {
        const {frame, world} = renderField(FOCUSED);
        const caretLeft = FIELD_TEXT.length * UNIT_WIDTH_PX;
        expect([...rgbsIn(frame, caretLeft, 0, caretLeft + 1, UNIT_HEIGHT_PX)]).toEqual([CARET_RGB]);
        expect([...rgbsIn(frame, caretLeft + 1, 0, FIELD_WIDTH * UNIT_WIDTH_PX, SIZE.heightPx)]).toEqual([BACKGROUND_RGB]);
        expect([...rgbsIn(frame, caretLeft, UNIT_HEIGHT_PX, caretLeft + 1, SIZE.heightPx)]).toEqual([BACKGROUND_RGB]);
        expect(glyphMatchesFont(frame, "b", UNIT_WIDTH_PX, 0, RED_RGB, BACKGROUND_RGB)).toBe(true);
        const tiles = world.resources.get(PixelFramebuffer).drawnTiles;
        expect(tiles.drawn[Math.floor(caretLeft / DRAWN_TILE_SIZE_PX)]).toBe(DRAWN);
    });

    test("an unfocused field draws no caret, and a caret outside its clip is not drawn", () => {
        expect(rgbsIn(renderField(UNFOCUSED).frame, 0, 0, SIZE.widthPx, SIZE.heightPx).has(CARET_RGB)).toBe(false);
        const clipped = renderField(FOCUSED, NARROW_PANEL_WIDTH).frame;
        expect(rgbsIn(clipped, 0, 0, SIZE.widthPx, SIZE.heightPx).has(CARET_RGB)).toBe(false);
        expect([...rgbsIn(clipped, NARROW_PANEL_WIDTH * UNIT_WIDTH_PX, 0, SIZE.widthPx, SIZE.heightPx)]).toEqual([BACKGROUND_RGB]);
    });

    interface GlyphSourceCase {
        readonly rendered: Rendered;
        readonly host: SolidGlyphSource;
        readonly settings: UiDisplaySettings | undefined;
    }

    function renderGlyphSourceCase(glyphSource: UiGlyphSourceKind | undefined, withHostGlyphs: boolean, scale: number = 1): GlyphSourceCase {
        const host = new SolidGlyphSource();
        const settings = glyphSource === undefined ? undefined : Object.assign(new UiDisplaySettings(), {glyphSource});
        const rendered = render((em, world) => {
            if (withHostGlyphs) world.resources.insert(new HostGlyphSource(host));
            if (settings !== undefined) world.resources.insert(settings);
            em.createEntity("root", [uiScale(scale), text("A", TextColor.RED)]);
        });
        return {rendered, host, settings};
    }

    function drawsSolidGlyph(frame: PixelFrame, widthPx: number, heightPx: number): boolean {
        const colours = rgbsIn(frame, 0, 0, widthPx, heightPx);
        return colours.size === 1 && colours.has(RED_RGB);
    }

    test("without display settings the pixel font draws even when the host offers glyphs", () => {
        const {rendered, host} = renderGlyphSourceCase(NO_DISPLAY_SETTINGS, WITH_HOST_GLYPHS);
        expect(glyphMatchesFont(rendered.frame, "A", 0, 0, RED_RGB, BACKGROUND_RGB)).toBe(true);
        expect(host.requests).toEqual([]);
    });

    test("settings asking for the pixel font keep it when the host offers glyphs", () => {
        const {rendered, host} = renderGlyphSourceCase(UI_GLYPH_SOURCES.pixelFont, WITH_HOST_GLYPHS);
        expect(glyphMatchesFont(rendered.frame, "A", 0, 0, RED_RGB, BACKGROUND_RGB)).toBe(true);
        expect(host.requests).toEqual([]);
    });

    test("settings asking for host glyphs draw the host's coverage at the root's glyph size", () => {
        const {rendered, host} = renderGlyphSourceCase(UI_GLYPH_SOURCES.host, WITH_HOST_GLYPHS, SCALED);
        expect(drawsSolidGlyph(rendered.frame, SCALED_UNIT_WIDTH_PX, SCALED_UNIT_HEIGHT_PX)).toBe(true);
        expect(host.requests[0]).toEqual({codePoint: "A".codePointAt(0)!, widthPx: SCALED_UNIT_WIDTH_PX, heightPx: SCALED_UNIT_HEIGHT_PX});
    });

    test("settings asking for host glyphs fall back to the pixel font when the host has none", () => {
        const {rendered} = renderGlyphSourceCase(UI_GLYPH_SOURCES.host, WITHOUT_HOST_GLYPHS);
        expect(glyphMatchesFont(rendered.frame, "A", 0, 0, RED_RGB, BACKGROUND_RGB)).toBe(true);
    });

    test("changing the settings switches the glyph source on the next frame", () => {
        const {rendered, settings} = renderGlyphSourceCase(UI_GLYPH_SOURCES.host, WITH_HOST_GLYPHS);
        const world = rendered.world;
        expect(drawsSolidGlyph(rendered.frame, UNIT_WIDTH_PX, UNIT_HEIGHT_PX)).toBe(true);
        settings!.glyphSource = UI_GLYPH_SOURCES.pixelFont;
        world.step();
        expect(glyphMatchesFont(world.resources.get(PixelFramebuffer).toPixelFrame(), "A", 0, 0, RED_RGB, BACKGROUND_RGB)).toBe(true);
    });
});

describe("UiPixelPassSystem text backgrounds", () => {
    const RUN_COLUMNS = 2;
    const RUN_START_COLUMN = (CONTENT_WIDTH - RUN_COLUMNS) / 2;

    test("the background fills exactly the run's units under its glyphs", () => {
        const {frame} = render(em => {
            const rootLayout = new UiLayout();
            rootLayout.align = "start";
            const root = em.createEntity("root", [uiScale(1), rootLayout]);
            const label = text("ab", TextColor.YELLOW, "center");
            label.background = TextColor.RED;
            attach(em, root, [em.createEntity("label", [label, fixedWidth(CONTENT_WIDTH)])]);
        });
        const left = RUN_START_COLUMN * UNIT_WIDTH_PX, right = left + RUN_COLUMNS * UNIT_WIDTH_PX;
        const filled = boundsOf(frame, RED_RGB);
        expect([filled.left, filled.top, filled.right, filled.bottom]).toEqual([left, 0, right, UNIT_HEIGHT_PX]);
        expect(glyphMatchesFont(frame, "a", left, 0, YELLOW_RGB, RED_RGB)).toBe(true);
        expect([...rgbsIn(frame, 0, 0, left, UNIT_HEIGHT_PX)]).toEqual([BACKGROUND_RGB]);
        expect([...rgbsIn(frame, right, 0, CONTENT_WIDTH * UNIT_WIDTH_PX, UNIT_HEIGHT_PX)]).toEqual([BACKGROUND_RGB]);
    });
});

describe("UiPixelPassSystem toggles", () => {
    const GREEN_RGB = resolveTextColorRgb(TextColor.GREEN, BACKGROUND_RGB);
    const TOGGLE_LABEL = "On";
    const LABEL_COLUMN = 4;
    const KNOB_ON_COLUMN = 2;
    const KNOB_OFF_COLUMN = 1;

    function renderToggle(look: UiToggleLookChoice, on: boolean): PixelFrame {
        return render((em, world) => {
            createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS]);
            const rootLayout = new UiLayout();
            rootLayout.align = "start";
            const root = em.createEntity("root", [uiScale(1), rootLayout]);
            const toggle = Object.assign(new UiToggle(), {on, look, onColor: TextColor.GREEN, offColor: TextColor.RED});
            const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.YELLOW});
            attach(em, root, [em.createEntity("toggle", [toggle, button, text(TOGGLE_LABEL, TextColor.DEFAULT)])]);
        }).frame;
    }

    function knobAt(frame: PixelFrame, column: number, rgb: number): boolean {
        const left = column * UNIT_WIDTH_PX;
        const colours = rgbsIn(frame, left, 0, left + UNIT_WIDTH_PX, UNIT_HEIGHT_PX);
        return colours.size === 1 && colours.has(rgb);
    }

    test("a checkbox draws its indicator glyphs in the on or off colour and its label after the gap in the label colour", () => {
        const checked = renderToggle("checkbox", true);
        expect(["[", "x", "]"].map((glyph, column) => glyphMatchesFont(checked, glyph, column * UNIT_WIDTH_PX, 0, GREEN_RGB, BACKGROUND_RGB))).toEqual([true, true, true]);
        expect(glyphMatchesFont(checked, "O", LABEL_COLUMN * UNIT_WIDTH_PX, 0, YELLOW_RGB, BACKGROUND_RGB)).toBe(true);
        const unchecked = renderToggle("checkbox", false);
        expect(glyphMatchesFont(unchecked, "[", 0, 0, RED_RGB, BACKGROUND_RGB) && glyphMatchesFont(unchecked, " ", UNIT_WIDTH_PX, 0, RED_RGB, BACKGROUND_RGB)).toBe(true);
    });

    test("a switch fills its knob unit on the right when on and on the left when off", () => {
        const on = renderToggle("switch", true), off = renderToggle("switch", false);
        expect([knobAt(on, KNOB_ON_COLUMN, GREEN_RGB), knobAt(on, KNOB_OFF_COLUMN, BACKGROUND_RGB)]).toEqual([true, true]);
        expect([knobAt(off, KNOB_OFF_COLUMN, RED_RGB), knobAt(off, KNOB_ON_COLUMN, BACKGROUND_RGB)]).toEqual([true, true]);
    });
});

describe("UiPixelPassSystem sliders", () => {
    const GREEN_RGB = resolveTextColorRgb(TextColor.GREEN, BACKGROUND_RGB);
    const SLIDER_LABEL = "4";
    const LAST_VALUE = 9;
    const FILLED_COLUMN = 1;
    const THUMB_COLUMN = 5;
    const EMPTY_COLUMN = 6;
    const END_COLUMN = 11;
    const LABEL_COLUMN = 13;

    function renderSlider(value: number): PixelFrame {
        return render((em, world) => {
            createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_SLIDER_SYSTEMS]);
            const rootLayout = new UiLayout();
            rootLayout.align = "start";
            const root = em.createEntity("root", [uiScale(1), rootLayout]);
            const slider = Object.assign(new UiSlider(), {value, min: 0, max: LAST_VALUE, fillColor: TextColor.GREEN, trackColor: TextColor.BLUE, thumbColor: TextColor.RED});
            const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.YELLOW});
            attach(em, root, [em.createEntity("slider", [slider, button, text(SLIDER_LABEL, TextColor.DEFAULT)])]);
        }).frame;
    }

    function solidAt(frame: PixelFrame, column: number, rgb: number): boolean {
        const left = column * UNIT_WIDTH_PX;
        const colours = rgbsIn(frame, left, 0, left + UNIT_WIDTH_PX, UNIT_HEIGHT_PX);
        return colours.size === 1 && colours.has(rgb);
    }

    test("a slider draws its caps and empty part as track-coloured glyphs, fills its filled part and thumb solid, and draws its label after the gap", () => {
        const frame = renderSlider(4);
        expect([glyphMatchesFont(frame, "[", 0, 0, BLUE_RGB, BACKGROUND_RGB), glyphMatchesFont(frame, "]", END_COLUMN * UNIT_WIDTH_PX, 0, BLUE_RGB, BACKGROUND_RGB)]).toEqual([true, true]);
        expect([solidAt(frame, FILLED_COLUMN, GREEN_RGB), solidAt(frame, THUMB_COLUMN, RED_RGB)]).toEqual([true, true]);
        expect(glyphMatchesFont(frame, "\u2591", EMPTY_COLUMN * UNIT_WIDTH_PX, 0, BLUE_RGB, BACKGROUND_RGB)).toBe(true);
        expect(glyphMatchesFont(frame, SLIDER_LABEL, LABEL_COLUMN * UNIT_WIDTH_PX, 0, YELLOW_RGB, BACKGROUND_RGB)).toBe(true);
    });

    test("the thumb moves to the first column at the minimum", () => {
        const frame = renderSlider(0);
        expect([solidAt(frame, FILLED_COLUMN, RED_RGB), glyphMatchesFont(frame, "\u2591", (FILLED_COLUMN + 1) * UNIT_WIDTH_PX, 0, BLUE_RGB, BACKGROUND_RGB)]).toEqual([true, true]);
    });
});

describe("UiPixelPassSystem modals and tooltips", () => {
    const WHITE_RGB = resolveTextColorRgb(TextColor.WHITE, BACKGROUND_RGB);
    const DIALOG_WIDTH = 10;
    const DIALOG_HEIGHT = 4;
    const DIALOG_LEFT = 10;
    const DIALOG_TOP = 3;
    const QUESTION_COLUMN = DIALOG_LEFT + 2;
    const QUESTION_ROW = DIALOG_TOP + 1;
    const HELP_TIP = "Opens help";
    const WAIT_MS = 5000;
    const NO_TIME_MS = 0;
    const TIP_ROW = 1;
    const TIP_TEXT_COLUMN = 1;

    function renderModal(fields: Partial<UiModal>): PixelFrame {
        return render((em, world) => {
            createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_MODAL_SYSTEMS]);
            em.createEntity("page", [uiScale(1), text("behind", TextColor.YELLOW)]);
            const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: DIALOG_WIDTH, height: DIALOG_HEIGHT});
            const dialog = em.createEntity("dialog", [new UiBox(), new UiLayout(), size]);
            attach(em, dialog, [em.createEntity("question", [text("Sure?", TextColor.WHITE)])]);
            const modal = em.createEntity("modal", [uiScale(1), Object.assign(new UiModal(), fields)]);
            attach(em, modal, [dialog]);
        }).frame;
    }

    test("a modal draws its dialog centred over a see-through backdrop, and a coloured backdrop covers the roots below", () => {
        const dialogRgb = resolveTextColorRgb(builtInUiModalTheme().background, BACKGROUND_RGB);
        const clear = renderModal({});
        expect(glyphMatchesFont(clear, "b", 0, 0, YELLOW_RGB, BACKGROUND_RGB)).toBe(true);
        expect(glyphMatchesFont(clear, "S", QUESTION_COLUMN * UNIT_WIDTH_PX, QUESTION_ROW * UNIT_HEIGHT_PX, WHITE_RGB, dialogRgb)).toBe(true);
        const covered = renderModal({backdrop: TextColor.BLUE});
        expect([...rgbsIn(covered, 0, 0, UNIT_WIDTH_PX, UNIT_HEIGHT_PX)]).toEqual([BLUE_RGB]);
    });

    test("a tooltip draws its text below its node in the theme colours after the hover delay", () => {
        const presenter = new MemoryPixelPresenter(SIZE);
        const world = new World({platform: new MemoryPlatform()});
        installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
        pinTerminalLookThemes(world);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS]);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        const root = em.createEntity("root", [uiScale(1), rootLayout]);
        attach(em, root, [em.createEntity("help", [text("help", TextColor.WHITE), Object.assign(new UiTooltip(), {text: HELP_TIP})])]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        world.resources.getOrCreate(Input).enqueue({type: "pointerMove", x: 1, y: 0, ...NO_MODIFIERS});
        world.step(NO_TIME_MS);
        world.step(WAIT_MS);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step(NO_TIME_MS);
        const style = builtInUiTooltipTheme();
        const backgroundRgb = resolveTextColorRgb(style.background, BACKGROUND_RGB), foregroundRgb = resolveTextColorRgb(style.foreground, BACKGROUND_RGB);
        expect(glyphMatchesFont(presenter.lastFrame!, "O", TIP_TEXT_COLUMN * UNIT_WIDTH_PX, TIP_ROW * UNIT_HEIGHT_PX, foregroundRgb, backgroundRgb)).toBe(true);
    });
});

class RowNumberFillSystem extends System {
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);

    onUpdate() {
        this._rows.stream({read: {row: UiListRow}, write: {text: UiText}}, {filterLastUpdated: this.lastUpdateStamp}).consume(({row, text}) => {
            const label = `row ${row.index}`;
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }
}

describe("UiPixelPassSystem lists", () => {
    const LIST_WIDTH = 12;
    const LIST_HEIGHT = 5;
    const LIST_ROWS = 50;
    const FIRST_SHOWN = 10;
    const SELECTED = 12;
    const LABEL_COLUMN = 1;

    test("a scrolled list draws its window of rows, the selected cursor row over the focused selection colour", () => {
        const presenter = new MemoryPixelPresenter(SIZE);
        const world = new World({platform: new MemoryPlatform()});
        installPixelsBackend(world, presenter, PIXELS_UI_PASSES);
        pinTerminalLookThemes(world);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS]);
        world.getOrCreateSystem(RowNumberFillSystem);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: LIST_WIDTH, height: LIST_HEIGHT});
        const list = em.createEntity("names", [uiScale(1), Object.assign(new UiList(), {rowCount: LIST_ROWS, selection: "multi"}), size]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        selectListRows(world, list, [SELECTED]);
        em.getComponent<UiScroll>(list, UiScroll)!.scrollY = FIRST_SHOWN;
        world.resources.getOrCreate(UiFocus).focus(list);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const frame = presenter.lastFrame!;
        const style = builtInUiListTheme();
        const selectedRgb = resolveTextColorRgb(style.focusedSelectedRowBackground, BACKGROUND_RGB);
        const cursorRgb = resolveTextColorRgb(style.cursorRowForeground, BACKGROUND_RGB);
        const selectedTop = (SELECTED - FIRST_SHOWN) * UNIT_HEIGHT_PX;
        expect(glyphMatchesFont(frame, "r", LABEL_COLUMN * UNIT_WIDTH_PX, selectedTop, cursorRgb, selectedRgb)).toBe(true);
        expect(rgbsIn(frame, 0, 0, UNIT_WIDTH_PX, UNIT_HEIGHT_PX)).toEqual(new Set([BACKGROUND_RGB]));
        expect(rgbsIn(frame, 0, selectedTop, UNIT_WIDTH_PX, selectedTop + UNIT_HEIGHT_PX)).toEqual(new Set([selectedRgb]));
    });
});

class NestedTreeSource implements UiTreeSource {
    private readonly _children = new Map<UiTreeKey, readonly UiTreeKey[]>([["root", ["child"]], ["child", ["leaf"]], ["other", ["hidden"]]]);

    public sourcesTreeOf(): boolean {
        return true;
    }

    public versionOf(): number {
        return 0;
    }

    public rootsOf(): readonly UiTreeKey[] {
        return ["root", "other"];
    }

    public childrenOf(_view: Entity, key: UiTreeKey): readonly UiTreeKey[] {
        return this._children.get(key) ?? [];
    }

    public labelOf(_view: Entity, key: UiTreeKey): string {
        return String(key);
    }
}

describe("UiPixelPassSystem tree views", () => {
    const TREE_WIDTH = 16;
    const TREE_HEIGHT = 5;
    const MAGENTA_RGB = resolveTextColorRgb(TextColor.MAGENTA, BACKGROUND_RGB);
    const COLLAPSED = false;

    interface DrawnCell {
        readonly column: number;
        readonly row: number;
    }

    function unitColours(frame: PixelFrame, cell: DrawnCell): Set<number> {
        const left = cell.column * UNIT_WIDTH_PX, top = cell.row * UNIT_HEIGHT_PX;
        return rgbsIn(frame, left, top, left + UNIT_WIDTH_PX, top + UNIT_HEIGHT_PX);
    }

    test("a three-level tree draws each parent's disclosure at its depth's indent in the tree theme's colour, before the indented label", () => {
        const host = new SolidGlyphSource();
        const {frame} = render((em, world) => {
            createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS]);
            world.resources.insert(new HostGlyphSource(host));
            world.resources.getOrCreate(UiTreeSources).add(new NestedTreeSource());
            world.resources.insert(Object.assign(new UiTreeTheme(), {disclosureColor: TextColor.MAGENTA}));
            world.resources.insert(Object.assign(new UiDisplaySettings(), {glyphSource: UI_GLYPH_SOURCES.host}));
            const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: TREE_WIDTH, height: TREE_HEIGHT});
            const view = em.createEntity("tree", [uiScale(1), new UiTreeView(), Object.assign(new UiList(), {rowForeground: TextColor.YELLOW}), size]);
            for (let step = 0; step < SETTLE_STEPS; step++) world.step();
            setTreeNodeExpanded(world, view, "other", COLLAPSED);
        });
        const disclosures: DrawnCell[] = [{column: 1, row: 0}, {column: 3, row: 1}, {column: 1, row: 3}];
        expect(disclosures.map(cell => [...unitColours(frame, cell)])).toEqual([[MAGENTA_RGB], [MAGENTA_RGB], [MAGENTA_RGB]]);
        const labels: DrawnCell[] = [{column: 3, row: 0}, {column: 5, row: 1}, {column: 7, row: 2}, {column: 3, row: 3}];
        expect(labels.map(cell => [...unitColours(frame, cell)])).toEqual([[YELLOW_RGB], [YELLOW_RGB], [YELLOW_RGB], [YELLOW_RGB]]);
        expect([{column: 5, row: 2}, {column: 2, row: 0}].map(cell => [...unitColours(frame, cell)])).toEqual([[BACKGROUND_RGB], [BACKGROUND_RGB]]);
        const requested = new Set(host.requests.map(request => request.codePoint));
        expect([requested.has(TREE_EXPANDED_GLYPH), requested.has(TREE_COLLAPSED_GLYPH)]).toEqual([true, true]);
    });
});

describe("UiPixelPassSystem drop indicator", () => {
    const TREE_WIDTH = 16;
    const TREE_HEIGHT = 5;
    const LABEL_X = 8;
    const OTHER_ROW = 3;
    const LEAF_ROW = 2;
    const CHILD_ROW = 1;
    const MIDDLE = 0.5;
    const TOP_EDGE = 0.1;
    const NODE = "node";
    const PAST_LABEL_COLUMN = 12;
    const CONTENT_RIGHT_COLUMN = TREE_WIDTH - 1;
    const INDENT_COLUMN = 2;
    const LINE_PX = DROP_LINE_THICKNESS_UNITS * UNIT_HEIGHT_PX;
    const GREEN_RGB = resolveTextColorRgb(TextColor.GREEN, BACKGROUND_RGB);

    function dragOver(row: number, fraction: number): PixelFrame {
        return render((em, world) => {
            createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS]);
            world.resources.getOrCreate(UiTreeSources).add(new NestedTreeSource());
            world.resources.insert(Object.assign(new UiTreeTheme(), {dropOntoBackground: TextColor.GREEN, dropLineColor: TextColor.RED}));
            const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: TREE_WIDTH, height: TREE_HEIGHT});
            em.createEntity("tree", [uiScale(1), new UiTreeView(), size, Object.assign(new UiDraggable(), {kind: NODE}), Object.assign(new UiDropTarget(), {accepts: [NODE]})]);
            const input = world.resources.getOrCreate(Input);
            for (let step = 0; step < SETTLE_STEPS; step++) world.step();
            input.enqueue({type: "pointerMove", x: LABEL_X, y: OTHER_ROW + MIDDLE, ...NO_MODIFIERS});
            input.enqueue({type: "pointerDown", button: PointerButton.Left, x: LABEL_X, y: OTHER_ROW + MIDDLE, ...NO_MODIFIERS});
            world.step();
            input.enqueue({type: "pointerMove", x: LABEL_X, y: row + fraction, ...NO_MODIFIERS});
        }).frame;
    }

    test("onto paints the hovered row's label area, from its indent to the content's end, in the drop background", () => {
        const frame = dragOver(LEAF_ROW, MIDDLE);
        const top = LEAF_ROW * UNIT_HEIGHT_PX;
        expect(rgbsIn(frame, PAST_LABEL_COLUMN * UNIT_WIDTH_PX, top, CONTENT_RIGHT_COLUMN * UNIT_WIDTH_PX, top + UNIT_HEIGHT_PX)).toEqual(new Set([GREEN_RGB]));
        expect(rgbsIn(frame, INDENT_COLUMN * UNIT_WIDTH_PX, top, (INDENT_COLUMN + 1) * UNIT_WIDTH_PX, top + UNIT_HEIGHT_PX).has(GREEN_RGB)).toBe(false);
    });

    test("before draws a thin line in the line colour along the top edge of the hovered row's label area and leaves the rest of the row alone", () => {
        const frame = dragOver(CHILD_ROW, TOP_EDGE);
        const top = CHILD_ROW * UNIT_HEIGHT_PX;
        const left = PAST_LABEL_COLUMN * UNIT_WIDTH_PX, right = CONTENT_RIGHT_COLUMN * UNIT_WIDTH_PX;
        expect(rgbsIn(frame, left, top, right, top + LINE_PX)).toEqual(new Set([RED_RGB]));
        expect(rgbsIn(frame, left, top + LINE_PX, right, top + UNIT_HEIGHT_PX).has(RED_RGB)).toBe(false);
        expect(rgbsIn(frame, INDENT_COLUMN * UNIT_WIDTH_PX, top, (INDENT_COLUMN + 1) * UNIT_WIDTH_PX, top + LINE_PX).has(RED_RGB)).toBe(false);
    });
});
