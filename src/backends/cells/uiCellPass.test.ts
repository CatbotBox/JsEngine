import {describe, expect, test} from "../../engine/testing/harness";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {createSystems} from "../../engine/core/createSystems";
import {System, Unchanged} from "../../engine/core";
import {World} from "../../engine/core/world";
import type {Entity, EntityManager} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {TextColor} from "../../engine/rendering/textColor";
import {Children} from "../../engine/translation/children";
import {Parent} from "../../engine/translation/parent";
import type {UiBorderStyle, UiTextAlign, UiTextOverflow} from "../../engine/ui/layout/flexStyle";
import {UiBox} from "../../engine/ui/node/uiBox";
import {UiDisplaySettings} from "../../engine/ui/node/uiDisplaySettings";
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
import {UI_BUTTON_SYSTEMS} from "../../engine/ui/controls/uiButtonSystem";
import {UiToggle} from "../../engine/ui/controls/uiToggle";
import type {UiToggleLookChoice} from "../../engine/ui/controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../../engine/ui/controls/uiToggleSystem";
import {UiSlider} from "../../engine/ui/controls/uiSlider";
import {UI_SLIDER_SYSTEMS} from "../../engine/ui/controls/uiSliderSystem";
import {UiDropdown} from "../../engine/ui/dropdown/uiDropdown";
import {UI_DROPDOWN_SYSTEMS} from "../../engine/ui/dropdown/uiDropdownSystem";
import {builtInUiDropdownTheme} from "../../engine/ui/dropdown/uiDropdownTheme";
import {UI_POPUP_SYSTEMS} from "../../engine/ui/popup/uiPopupDismissSystem";
import {UiModal} from "../../engine/ui/popup/uiModal";
import {UI_MODAL_SYSTEMS} from "../../engine/ui/popup/uiModalSystem";
import {builtInUiModalTheme} from "../../engine/ui/popup/uiModalTheme";
import {UiTooltip} from "../../engine/ui/popup/uiTooltip";
import {UI_TOOLTIP_SYSTEMS} from "../../engine/ui/popup/uiTooltipSystem";
import {builtInUiTooltipTheme} from "../../engine/ui/popup/uiTooltipTheme";
import {UiList} from "../../engine/ui/list/uiList";
import {UiListRow} from "../../engine/ui/list/uiListRow";
import {selectListRows} from "../../engine/ui/list/uiListSelecting";
import {UI_LIST_SYSTEMS} from "../../engine/ui/list/uiListLookSystem";
import {builtInUiListTheme} from "../../engine/ui/list/uiListTheme";
import {UiTreeSources} from "../../engine/ui/list/uiTreeSources";
import type {UiTreeSource} from "../../engine/ui/list/uiTreeSources";
import {UiTreeTheme} from "../../engine/ui/list/uiTreeTheme";
import {UiTreeView} from "../../engine/ui/list/uiTreeView";
import type {UiTreeKey} from "../../engine/ui/list/uiTreeView";
import {setTreeNodeExpanded} from "../../engine/ui/list/uiTreeNodes";
import {UI_TREE_VIEW_SYSTEMS} from "../../engine/ui/list/uiTreeRenameSystem";
import {UiDraggable} from "../../engine/ui/input/uiDraggable";
import {UiDropTarget} from "../../engine/ui/input/uiDropTarget";
import {UI_DRAG_DROP_SYSTEMS} from "../../engine/ui/input/uiDragDropSystem";
import {PointerButton} from "../../engine/input/pointerButton";
import type {InputEvent} from "../../engine/input/inputEvent";
import {Input} from "../../engine/input/input";
import {NO_MODIFIERS} from "../../engine/input/inputEvent";
import {Key} from "../../engine/input/key";
import {CellKind, copyCellFrame} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";

const COLUMNS = 30;
const ROWS = 10;
const PANEL_WIDTH = 10;
const PANEL_HEIGHT = 6;
const BORDER_COLUMNS = 2;
const CONTENT_WIDTH = PANEL_WIDTH - BORDER_COLUMNS;
const SETTLE_STEPS = 3;
const REQUESTED_SCALE = 1.5;
const FIELD_TEXT = "abc";
const FIELD_WIDTH = 6;
const NARROW_PANEL_WIDTH = 2;
const LAST_GLYPH_COLUMN = 2;
const LABEL = "FPS 60";
const LABEL_ROWS = 1;
const BLANK_GLYPH = " ";
const START = 0;
const CENTER = 0.5;
const END = 1;
const UNSCALED = 1;
const SQUARE_CORNERS = 0;
const ROUNDED_CORNERS = 1;
const DISPLAY_SCALES: readonly number[] = [UNSCALED, REQUESTED_SCALE];

interface AnchorCase {
    readonly name: string;
    readonly x: number;
    readonly y: number;
}

const ANCHORS: readonly AnchorCase[] = [
    {name: "top-left", x: START, y: START},
    {name: "top-right", x: END, y: START},
    {name: "bottom-left", x: START, y: END},
    {name: "bottom-right", x: END, y: END},
    {name: "middle-center", x: CENTER, y: CENTER},
];

interface DrawnCell {
    readonly glyph: string;
    readonly foreground: number;
    readonly background: number;
    readonly kind: number;
}

class FrameKeeper implements CellPresenter {
    public lastFrame: CellFrame | undefined;

    public size(): CellPresenterSize {
        return {columns: COLUMNS, rows: ROWS};
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: CellFrame): void {
        this.lastFrame = copyCellFrame(frame);
    }
}

function cellAt(frame: CellFrame, x: number, y: number): DrawnCell {
    const index = y * frame.width + x;
    return {glyph: String.fromCodePoint(frame.glyph[index]), foreground: frame.foreground[index], background: frame.background[index], kind: frame.kind[index]};
}

function rowText(frame: CellFrame, y: number, fromX: number, toX: number): string {
    let text = "";
    for (let x = fromX; x < toX; x++) text += cellAt(frame, x, y).glyph;
    return text;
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

function box(background: TextColor, border: UiBorderStyle, borderColor: TextColor): UiBox {
    const component = new UiBox();
    component.background = background;
    component.border = border;
    component.borderColor = borderColor;
    return component;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function renderPanel(border: UiBorderStyle = "single", requestedScale: number = 1, cornerRadius: number = SQUARE_CORNERS): {frame: CellFrame, world: World} {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, CELLS_UI_PASSES);
    const em = world.entityManager;
    em.createEntity("camera", [new Camera()]);
    const rootLayout = new UiLayout();
    rootLayout.align = "start";
    const rootScale = new UiScale();
    rootScale.scale = requestedScale;
    const root = em.createEntity("root", [rootScale, rootLayout]);
    const panelLayout = new UiLayout();
    panelLayout.align = "start";
    panelLayout.clip = true;
    const panel = em.createEntity("panel", [panelLayout, fixedWidth(PANEL_WIDTH), Object.assign(box(TextColor.BLUE, border, TextColor.BRIGHT_WHITE), {cornerRadius})]);
    attach(em, root, [panel]);
    attach(em, panel, [
        em.createEntity("hello", [text("Hello", TextColor.YELLOW)]),
        em.createEntity("centred", [text("ab", TextColor.GREEN, "center"), fixedWidth(CONTENT_WIDTH)]),
        em.createEntity("ellipsis", [text("abcdefghijkl", TextColor.CYAN, "start", "ellipsis"), fixedWidth(CONTENT_WIDTH)]),
        em.createEntity("wide", [text("0123456789ABCDEF", TextColor.RED)]),
    ]);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return {frame: presenter.lastFrame!, world};
}

function renderScrollList(): CellFrame {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, [...CELLS_UI_PASSES]);
    const em = world.entityManager;
    em.createEntity("camera", [new Camera()]);
    const rootLayout = new UiLayout();
    rootLayout.align = "start";
    const root = em.createEntity("root", [rootLayout]);
    const size = fixedWidth(PANEL_WIDTH);
    size.heightMode = "fixed";
    size.height = PANEL_HEIGHT;
    const list = em.createEntity("list", [new UiScroll(), size]);
    attach(em, root, [list]);
    const rows: Entity[] = [];
    for (let i = 0; i < PANEL_HEIGHT * 2; i++) rows.push(em.createEntity(`row${i}`, [text(`item ${i}`, TextColor.YELLOW)]));
    attach(em, list, rows);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return presenter.lastFrame!;
}

function renderAnchoredLabel(anchor: AnchorCase, displayScale: number): CellFrame {
    const presenter = new FrameKeeper();
    const world = new World({platform: new MemoryPlatform()});
    installCellsBackend(world, presenter, [...CELLS_UI_PASSES]);
    const em = world.entityManager;
    em.createEntity("camera", [new Camera()]);
    world.resources.insert(Object.assign(new UiDisplaySettings(), {scale: displayScale}));
    em.createEntity("fps", [text(LABEL, TextColor.YELLOW), Object.assign(new UiOffset(), {anchorX: anchor.x, anchorY: anchor.y})]);
    for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    return presenter.lastFrame!;
}

function shownGlyph(frame: CellFrame, x: number, y: number): string {
    const cell = cellAt(frame, x, y);
    return cell.kind === CellKind.Background ? String.fromCodePoint(frame.backgroundStyle.glyph) : cell.glyph;
}

function screenRows(frame: CellFrame): string[] {
    const rows: string[] = [];
    for (let y = 0; y < ROWS; y++) {
        let row = "";
        for (let x = 0; x < COLUMNS; x++) row += shownGlyph(frame, x, y);
        rows.push(row);
    }
    return rows;
}

function rowsWithLabelAt(column: number, row: number): string[] {
    const blank = BLANK_GLYPH.repeat(COLUMNS);
    const rows: string[] = [];
    for (let y = 0; y < ROWS; y++) rows.push(y === row ? blank.slice(0, column) + LABEL + blank.slice(column + LABEL.length) : blank);
    return rows;
}

describe("UiCellPassSystem root placement", () => {
    for (const anchor of ANCHORS) {
        for (const displayScale of DISPLAY_SCALES) {
            test(`a lone ${LABEL} root anchored ${anchor.name} draws in that place of the screen at display scale ${displayScale}`, () => {
                const column = Math.round(anchor.x * (COLUMNS - LABEL.length)), row = Math.round(anchor.y * (ROWS - LABEL_ROWS));
                expect(screenRows(renderAnchoredLabel(anchor, displayScale))).toEqual(rowsWithLabelAt(column, row));
            });
        }
    }
});

describe("UiCellPassSystem", () => {
    test("a single border draws box-drawing corners and edges over the box's background", () => {
        const {frame} = renderPanel();
        const right = PANEL_WIDTH - 1, bottom = PANEL_HEIGHT - 1;
        expect([cellAt(frame, 0, 0).glyph, cellAt(frame, right, 0).glyph, cellAt(frame, 0, bottom).glyph, cellAt(frame, right, bottom).glyph]).toEqual(["┌", "┐", "└", "┘"]);
        expect(rowText(frame, 0, 1, right)).toBe("─".repeat(CONTENT_WIDTH));
        expect(rowText(frame, bottom, 1, right)).toBe("─".repeat(CONTENT_WIDTH));
        for (let y = 1; y < bottom; y++) expect([cellAt(frame, 0, y).glyph, cellAt(frame, right, y).glyph]).toEqual(["│", "│"]);
        expect(cellAt(frame, 0, 0)).toEqual({glyph: "┌", foreground: TextColor.BRIGHT_WHITE, background: TextColor.BLUE, kind: CellKind.Text});
    });

    test("double and thick borders use their own box-drawing glyphs", () => {
        const right = PANEL_WIDTH - 1, bottom = PANEL_HEIGHT - 1;
        const corners = (frame: CellFrame) => [cellAt(frame, 0, 0), cellAt(frame, right, 0), cellAt(frame, 0, bottom), cellAt(frame, right, bottom), cellAt(frame, 1, 0), cellAt(frame, 0, 1)]
            .map(cell => cell.glyph).join("");
        expect(corners(renderPanel("double").frame)).toBe("╔╗╚╝═║");
        expect(corners(renderPanel("thick").frame)).toBe("┏┓┗┛━┃");
    });

    test("a corner radius rounds a single border's corners and leaves double and thick corners and the fill as they are", () => {
        const right = PANEL_WIDTH - 1, bottom = PANEL_HEIGHT - 1;
        const corners = (frame: CellFrame) => [cellAt(frame, 0, 0), cellAt(frame, right, 0), cellAt(frame, 0, bottom), cellAt(frame, right, bottom), cellAt(frame, 1, 0), cellAt(frame, 0, 1)]
            .map(cell => cell.glyph).join("");
        const rounded = renderPanel("single", UNSCALED, ROUNDED_CORNERS).frame;
        expect(corners(rounded)).toBe("╭╮╰╯─│");
        expect(cellAt(rounded, 0, 0).background).toBe(TextColor.BLUE);
        expect(corners(renderPanel("double", UNSCALED, ROUNDED_CORNERS).frame)).toBe("╔╗╚╝═║");
        expect(corners(renderPanel("thick", UNSCALED, ROUNDED_CORNERS).frame)).toBe("┏┓┗┛━┃");
    });

    test("text writes its glyphs in its foreground and keeps the box's background", () => {
        const {frame} = renderPanel();
        expect(rowText(frame, 1, 1, 6)).toBe("Hello");
        expect(cellAt(frame, 1, 1)).toEqual({glyph: "H", foreground: TextColor.YELLOW, background: TextColor.BLUE, kind: CellKind.Text});
        expect(cellAt(frame, 6, 1)).toEqual({glyph: " ", foreground: TextColor.DEFAULT, background: TextColor.BLUE, kind: CellKind.Text});
    });

    test("alignX center centres the line in the content box", () => {
        const {frame} = renderPanel();
        expect(rowText(frame, 2, 1, PANEL_WIDTH - 1)).toBe("   ab   ");
        expect(cellAt(frame, 4, 2).foreground).toBe(TextColor.GREEN);
    });

    test("an overflowing line ends in an ellipsis in its last visible column", () => {
        const {frame} = renderPanel();
        expect(rowText(frame, 3, 1, PANEL_WIDTH - 1)).toBe("abcdefg…");
    });

    test("text wider than its clipping parent is cut at the parent's border", () => {
        const {frame} = renderPanel();
        expect(rowText(frame, 4, 1, PANEL_WIDTH - 1)).toBe("01234567");
        expect(cellAt(frame, PANEL_WIDTH - 1, 4)).toEqual({glyph: "│", foreground: TextColor.BRIGHT_WHITE, background: TextColor.BLUE, kind: CellKind.Text});
        expect(cellAt(frame, PANEL_WIDTH, 4).kind).toBe(CellKind.Background);
    });

    test("cells lay a UI unit out as one cell whatever the root's scale", () => {
        const {frame, world} = renderPanel("single", REQUESTED_SCALE);
        expect(world.resources.get(UiScaleSnapping).effectiveScale(REQUESTED_SCALE)).toBe(1);
        expect(rowText(frame, 1, 1, 6)).toBe("Hello");
        expect(cellAt(frame, PANEL_WIDTH - 1, 0).glyph).toBe("┐");
    });

    test("an overflowing scroll region draws its thumb over its track in its last column, beside its rows", () => {
        const frame = renderScrollList();
        const barX = PANEL_WIDTH - 1, thumbRows = PANEL_HEIGHT / 2;
        const bar = Array.from({length: PANEL_HEIGHT}, (_, y) => cellAt(frame, barX, y).background);
        expect(bar).toEqual([...Array(thumbRows).fill(TextColor.WHITE), ...Array(PANEL_HEIGHT - thumbRows).fill(TextColor.BRIGHT_BLACK)]);
        expect(rowText(frame, 0, 0, 6)).toBe("item 0");
        expect(rowText(frame, PANEL_HEIGHT - 1, 0, 6)).toBe("item 5");
        expect(cellAt(frame, barX - 1, 0).background).toBe(TextColor.DEFAULT);
    });

    interface FieldScene {
        readonly focused: boolean;
        readonly caretColor: TextColor;
        readonly background?: TextColor;
        readonly panelWidth?: number;
        readonly caretOnLastGlyph?: boolean;
    }

    function renderField({focused, caretColor, background, panelWidth = FIELD_WIDTH, caretOnLastGlyph = false}: FieldScene): CellFrame {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, [...CELLS_UI_PASSES]);
        createSystems(world, UI_INPUT_SYSTEMS);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        const root = em.createEntity("root", [rootLayout]);
        const panelLayout = new UiLayout();
        panelLayout.align = "start";
        panelLayout.clip = true;
        const panel = em.createEntity("panel", [panelLayout, fixedWidth(panelWidth)]);
        const textField = new UiTextField();
        textField.text = FIELD_TEXT;
        textField.foreground = TextColor.YELLOW;
        textField.caretColor = caretColor;
        textField.selectOnFocus = false;
        const fieldComponents = background === undefined ? [textField, fixedWidth(FIELD_WIDTH)] : [textField, fixedWidth(FIELD_WIDTH), box(background, "none", TextColor.DEFAULT)];
        const field = em.createEntity("field", fieldComponents);
        attach(em, root, [panel]);
        attach(em, panel, [field]);
        if (focused) world.resources.getOrCreate(UiFocus).focus(field);
        if (caretOnLastGlyph) world.resources.getOrCreate(Input).enqueue({type: "keyDown", key: Key.Left, repeat: false, ...NO_MODIFIERS});
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return presenter.lastFrame!;
    }

    test("the caret inverts its cell: the glyph under it in the field's background over the caret colour", () => {
        const frame = renderField({focused: true, caretColor: TextColor.WHITE, background: TextColor.BLUE, caretOnLastGlyph: true});
        expect(rowText(frame, 0, 0, FIELD_TEXT.length)).toBe(FIELD_TEXT);
        expect(cellAt(frame, LAST_GLYPH_COLUMN, 0)).toEqual({glyph: "c", foreground: TextColor.BLUE, background: TextColor.WHITE, kind: CellKind.Text});
        expect(cellAt(frame, 1, 0)).toEqual({glyph: "b", foreground: TextColor.YELLOW, background: TextColor.BLUE, kind: CellKind.Text});
    });

    test("when the colour under the caret would not read on it, the caret draws its glyph in black or white instead", () => {
        const light = renderField({focused: true, caretColor: TextColor.WHITE});
        expect(cellAt(light, FIELD_TEXT.length, 0)).toEqual({glyph: " ", foreground: TextColor.BLACK, background: TextColor.WHITE, kind: CellKind.Text});
        const dark = renderField({focused: true, caretColor: TextColor.BLUE, caretOnLastGlyph: true});
        expect(cellAt(dark, LAST_GLYPH_COLUMN, 0)).toEqual({glyph: "c", foreground: TextColor.WHITE, background: TextColor.BLUE, kind: CellKind.Text});
    });

    test("an unfocused field draws no caret, and a caret outside its clip is not drawn", () => {
        const unfocused = renderField({focused: false, caretColor: TextColor.WHITE});
        expect(cellAt(unfocused, FIELD_TEXT.length, 0).kind).toBe(CellKind.Background);
        const clipped = renderField({focused: true, caretColor: TextColor.WHITE, panelWidth: NARROW_PANEL_WIDTH});
        expect(rowText(clipped, 0, 0, NARROW_PANEL_WIDTH)).toBe("ab");
        expect(cellAt(clipped, NARROW_PANEL_WIDTH, 0).kind).toBe(CellKind.Background);
        expect(cellAt(clipped, FIELD_TEXT.length, 0).kind).toBe(CellKind.Background);
    });
});

describe("UiCellPassSystem text backgrounds", () => {
    function renderBackgrounds(): CellFrame {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, [...CELLS_UI_PASSES]);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        const root = em.createEntity("root", [rootLayout]);
        const run = (value: string, alignX: UiTextAlign, overflow: UiTextOverflow = "clip") => {
            const component = text(value, TextColor.YELLOW, alignX, overflow);
            component.background = TextColor.RED;
            return em.createEntity(value, [component, fixedWidth(CONTENT_WIDTH)]);
        };
        attach(em, root, [run("ab", "start"), run("ab", "center"), run("ab", "end"), run("abcdefghijkl", "start", "ellipsis")]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return presenter.lastFrame!;
    }

    function backgroundColumns(frame: CellFrame, y: number): number[] {
        const columns: number[] = [];
        for (let x = 0; x < COLUMNS; x++) if (cellAt(frame, x, y).background === TextColor.RED) columns.push(x);
        return columns;
    }

    test("the background colours only the cells under each run, wherever alignX puts it", () => {
        const frame = renderBackgrounds();
        expect(backgroundColumns(frame, 0)).toEqual([0, 1]);
        expect(backgroundColumns(frame, 1)).toEqual([3, 4]);
        expect(backgroundColumns(frame, 2)).toEqual([6, 7]);
        expect(cellAt(frame, 3, 1)).toEqual({glyph: "a", foreground: TextColor.YELLOW, background: TextColor.RED, kind: CellKind.Text});
        expect(cellAt(frame, 2, 1).kind).toBe(CellKind.Background);
    });

    test("an ellipsised run is coloured up to and including its ellipsis", () => {
        const frame = renderBackgrounds();
        expect(rowText(frame, 3, 0, CONTENT_WIDTH)).toBe("abcdefg…");
        expect(backgroundColumns(frame, 3)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    });
});

describe("UiCellPassSystem toggles", () => {
    const TOGGLE_LABEL = "On";
    const SHOWN_COLUMNS = 7;

    function renderToggle(look: UiToggleLookChoice, on: boolean): CellFrame {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS]);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        const root = em.createEntity("root", [rootLayout]);
        const toggle = Object.assign(new UiToggle(), {on, look, onColor: TextColor.GREEN, offColor: TextColor.RED});
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.YELLOW});
        attach(em, root, [em.createEntity("toggle", [toggle, button, text(TOGGLE_LABEL, TextColor.DEFAULT)])]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return presenter.lastFrame!;
    }

    function shownRow(frame: CellFrame): string {
        return screenRows(frame)[0].slice(0, SHOWN_COLUMNS);
    }

    test("a checkbox writes its indicator in the on or off colour, then a gap, then its label in the label colour", () => {
        const checked = renderToggle("checkbox", true);
        expect(shownRow(checked)).toBe("[x] On ");
        expect([cellAt(checked, 1, 0).foreground, cellAt(checked, 4, 0).foreground]).toEqual([TextColor.GREEN, TextColor.YELLOW]);
        const unchecked = renderToggle("checkbox", false);
        expect([shownRow(unchecked), cellAt(unchecked, 0, 0).foreground]).toEqual(["[ ] On ", TextColor.RED]);
    });

    test("a switch draws its knob on the right when on and on the left when off", () => {
        expect(shownRow(renderToggle("switch", true))).toBe("( \u2588) On");
        expect(shownRow(renderToggle("switch", false))).toBe("(\u2588 ) On");
    });
});

describe("UiCellPassSystem sliders", () => {
    const SLIDER_LABEL = "4";
    const LAST_VALUE = 9;
    const SHOWN_COLUMNS = 14;
    const THUMB_COLUMN = 5;
    const LABEL_COLUMN = 13;
    const POSITIONS = 10;
    const FILLED = "\u2588";
    const EMPTY = "\u2591";

    function renderSlider(value: number): CellFrame {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_SLIDER_SYSTEMS]);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        const root = em.createEntity("root", [rootLayout]);
        const slider = Object.assign(new UiSlider(), {value, min: 0, max: LAST_VALUE, fillColor: TextColor.GREEN, trackColor: TextColor.BLUE, thumbColor: TextColor.RED});
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.YELLOW});
        attach(em, root, [em.createEntity("slider", [slider, button, text(SLIDER_LABEL, TextColor.DEFAULT)])]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return presenter.lastFrame!;
    }

    function shownRow(frame: CellFrame): string {
        return screenRows(frame)[0].slice(0, SHOWN_COLUMNS);
    }

    test("a slider writes its caps and empty part in the track colour, its filled part and thumb in theirs, then a gap and its label", () => {
        const frame = renderSlider(4);
        expect(shownRow(frame)).toBe(`[${FILLED.repeat(THUMB_COLUMN)}${EMPTY.repeat(POSITIONS - THUMB_COLUMN)}] ${SLIDER_LABEL}`);
        const colours = [0, 1, THUMB_COLUMN, THUMB_COLUMN + 1, LABEL_COLUMN].map(column => cellAt(frame, column, 0).foreground);
        expect(colours).toEqual([TextColor.BLUE, TextColor.GREEN, TextColor.RED, TextColor.BLUE, TextColor.YELLOW]);
    });

    test("the thumb sits on the first column at the minimum and on the last at the maximum", () => {
        expect(shownRow(renderSlider(0))).toBe(`[${FILLED}${EMPTY.repeat(POSITIONS - 1)}] ${SLIDER_LABEL}`);
        expect(shownRow(renderSlider(LAST_VALUE))).toBe(`[${FILLED.repeat(POSITIONS)}] ${SLIDER_LABEL}`);
    });
});

describe("UiCellPassSystem dropdowns", () => {
    const OPTIONS = ["low", "medium", "high"];
    const MEDIUM = 1;
    const SHOWN_COLUMNS = 10;
    const LIST_TOP = 1;
    const HIGHLIGHTED_ROW = LIST_TOP + 1 + MEDIUM;
    const LABEL_COLUMN = 2;
    const OPEN_STEPS = 2;

    function renderDropdown(opened: boolean): CellFrame {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_DROPDOWN_SYSTEMS]);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        const root = em.createEntity("root", [rootLayout]);
        const dropdown = Object.assign(new UiDropdown(), {options: OPTIONS, selected: MEDIUM});
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.YELLOW});
        const quality = em.createEntity("quality", [dropdown, button]);
        attach(em, root, [quality]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        if (opened) {
            world.resources.getOrCreate(UiFocus).focus(quality);
            const input = world.resources.getOrCreate(Input);
            input.enqueue({type: "keyDown", key: Key.Enter, repeat: false, ...NO_MODIFIERS});
            input.enqueue({type: "keyUp", key: Key.Enter, ...NO_MODIFIERS});
            for (let step = 0; step < OPEN_STEPS; step++) world.step();
        }
        return presenter.lastFrame!;
    }

    test("a closed dropdown writes its selected option, a gap and its indicator", () => {
        const frame = renderDropdown(false);
        expect(screenRows(frame).slice(0, LIST_TOP + 1).map(row => row.slice(0, SHOWN_COLUMNS))).toEqual(["medium ▾  ", "          "]);
        expect(cellAt(frame, 7, 0).foreground).toBe(TextColor.YELLOW);
    });

    test("an open dropdown draws its list below it as a bordered, filled box with the selected option highlighted", () => {
        const frame = renderDropdown(true);
        expect(screenRows(frame).slice(0, HIGHLIGHTED_ROW + 3).map(row => row.slice(0, SHOWN_COLUMNS))).toEqual([
            "medium ▾  ",
            "┌────────┐",
            "│ low    │",
            "│ medium │",
            "│ high   │",
            "└────────┘",
        ]);
        const style = builtInUiDropdownTheme();
        const highlighted = cellAt(frame, LABEL_COLUMN, HIGHLIGHTED_ROW), plain = cellAt(frame, LABEL_COLUMN, HIGHLIGHTED_ROW + 1);
        expect([highlighted.background, highlighted.foreground, plain.background]).toEqual([style.highlightBackground, style.highlightForeground, style.popupBackground]);
    });
});

describe("UiCellPassSystem modals and tooltips", () => {
    const BEHIND = "behind the dialog";
    const QUESTION = "Sure?";
    const DIALOG_WIDTH = 10;
    const DIALOG_HEIGHT = 4;
    const DIALOG_LEFT = (COLUMNS - DIALOG_WIDTH) / 2;
    const DIALOG_TOP = (ROWS - DIALOG_HEIGHT) / 2;
    const HELP = "help";
    const HELP_TIP = "Opens help";
    const WAIT_MS = 5000;
    const NO_TIME_MS = 0;
    const TIP_ROW = 1;

    function renderModal(fields: Partial<UiModal>): CellFrame {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_MODAL_SYSTEMS]);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        em.createEntity("page", [text(BEHIND, TextColor.YELLOW)]);
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: DIALOG_WIDTH, height: DIALOG_HEIGHT});
        const dialog = em.createEntity("dialog", [new UiBox(), new UiLayout(), size]);
        attach(em, dialog, [em.createEntity("question", [text(QUESTION, TextColor.WHITE)])]);
        const modal = em.createEntity("modal", [Object.assign(new UiModal(), fields)]);
        attach(em, modal, [dialog]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return presenter.lastFrame!;
    }

    test("a modal draws its dialog centred in the theme style over a see-through backdrop", () => {
        const frame = renderModal({});
        const rows = screenRows(frame);
        expect(rows[0].startsWith(BEHIND)).toBe(true);
        expect(rows.slice(DIALOG_TOP, DIALOG_TOP + DIALOG_HEIGHT).map(row => row.slice(DIALOG_LEFT, DIALOG_LEFT + DIALOG_WIDTH))).toEqual([
            "┌────────┐",
            "│ Sure?  │",
            "│        │",
            "└────────┘",
        ]);
        expect(cellAt(frame, DIALOG_LEFT + DIALOG_WIDTH - 2, DIALOG_TOP + 2).background).toBe(builtInUiModalTheme().background);
    });

    test("a coloured backdrop covers every root below the modal", () => {
        const frame = renderModal({backdrop: TextColor.BLUE});
        expect([cellAt(frame, 0, 0).glyph, cellAt(frame, 0, 0).background, cellAt(frame, COLUMNS - 1, ROWS - 1).background]).toEqual([BLANK_GLYPH, TextColor.BLUE, TextColor.BLUE]);
    });

    test("a tooltip draws below its node in the theme colours after the hover delay", () => {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS]);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const rootLayout = new UiLayout();
        rootLayout.align = "start";
        const root = em.createEntity("root", [rootLayout]);
        attach(em, root, [em.createEntity(HELP, [text(HELP, TextColor.WHITE), Object.assign(new UiTooltip(), {text: HELP_TIP})])]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const input = world.resources.getOrCreate(Input);
        input.enqueue({type: "pointerMove", x: 1, y: 0, ...NO_MODIFIERS});
        world.step(NO_TIME_MS);
        world.step(WAIT_MS);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step(NO_TIME_MS);
        const frame = presenter.lastFrame!;
        expect(screenRows(frame)[TIP_ROW].slice(0, HELP_TIP.length + 2)).toBe(` ${HELP_TIP} `);
        const style = builtInUiTooltipTheme();
        const tipCell = cellAt(frame, 1, TIP_ROW);
        expect([tipCell.background, tipCell.foreground]).toEqual([style.background, style.foreground]);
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

describe("UiCellPassSystem lists", () => {
    const LIST_WIDTH = 12;
    const LIST_HEIGHT = 6;
    const LIST_ROWS = 50;
    const FIRST_SHOWN = 10;
    const SELECTED = 11;
    const SHOWN_ROWS = LIST_HEIGHT - BORDER_COLUMNS;
    const LABEL_COLUMN = 2;
    const SCROLLBAR_COLUMN = LIST_WIDTH - 2;

    function renderList(): CellFrame {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS]);
        world.getOrCreateSystem(RowNumberFillSystem);
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: LIST_WIDTH, height: LIST_HEIGHT});
        const list = em.createEntity("names", [Object.assign(new UiList(), {rowCount: LIST_ROWS, selection: "multi"}), size, Object.assign(new UiBox(), {border: "single"})]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        selectListRows(world, list, [SELECTED]);
        em.getComponent<UiScroll>(list, UiScroll)!.scrollY = FIRST_SHOWN;
        world.resources.getOrCreate(UiFocus).focus(list);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return presenter.lastFrame!;
    }

    test("a scrolled list draws its window of rows inside its border beside the scrollbar, the selected cursor row in the focused theme colours", () => {
        const frame = renderList();
        const rows = screenRows(frame);
        expect(rows.slice(1, 1 + SHOWN_ROWS).map(row => row.slice(1, SCROLLBAR_COLUMN))).toEqual([" row 10  ", " row 11  ", " row 12  ", " row 13  "]);
        expect(rows[0].slice(0, LIST_WIDTH)).toBe("┌──────────┐");
        const style = builtInUiListTheme();
        const selected = cellAt(frame, LABEL_COLUMN, 1 + SELECTED - FIRST_SHOWN), plain = cellAt(frame, LABEL_COLUMN, 1);
        expect([selected.background, selected.foreground, plain.background === style.focusedSelectedRowBackground]).toEqual([style.focusedSelectedRowBackground, style.cursorRowForeground, false]);
        const scroll = new UiScroll();
        const scrollbar = new Set(rows.slice(1, 1 + SHOWN_ROWS).map((_row, y) => cellAt(frame, SCROLLBAR_COLUMN, 1 + y).background));
        expect(scrollbar).toEqual(new Set([scroll.trackColor, scroll.thumbColor]));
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

describe("UiCellPassSystem tree views", () => {
    const TREE_WIDTH = 16;
    const TREE_HEIGHT = 5;
    const FIRST_DISCLOSURE_COLUMN = 1;
    const CHILD_DISCLOSURE_COLUMN = 3;
    const COLLAPSED = false;

    test("a three-level tree indents each row by its depth and draws an open or closed disclosure before every parent in the tree theme's colour", () => {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS]);
        world.resources.getOrCreate(UiTreeSources).add(new NestedTreeSource());
        world.resources.insert(Object.assign(new UiTreeTheme(), {disclosureColor: TextColor.MAGENTA}));
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: TREE_WIDTH, height: TREE_HEIGHT});
        const view = em.createEntity("tree", [new UiTreeView(), size]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        setTreeNodeExpanded(world, view, "other", COLLAPSED);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        const frame = presenter.lastFrame!;
        expect(screenRows(frame).slice(0, 4).map(row => row.slice(0, TREE_WIDTH).trimEnd())).toEqual([" ▾ root", "   ▾ child", "       leaf", " ▸ other"]);
        expect([cellAt(frame, FIRST_DISCLOSURE_COLUMN, 0).foreground, cellAt(frame, CHILD_DISCLOSURE_COLUMN, 1).foreground, cellAt(frame, FIRST_DISCLOSURE_COLUMN, 3).foreground]).toEqual([TextColor.MAGENTA, TextColor.MAGENTA, TextColor.MAGENTA]);
        expect(cellAt(frame, FIRST_DISCLOSURE_COLUMN + 2, 0).foreground).not.toBe(TextColor.MAGENTA);
    });
});

describe("UiCellPassSystem drop indicator", () => {
    const TREE_WIDTH = 16;
    const TREE_HEIGHT = 5;
    const LABEL_X = 8;
    const OTHER_ROW = 3;
    const LEAF_ROW = 2;
    const CHILD_ROW = 1;
    const HIDDEN_ROW = 4;
    const CONTENT_RIGHT = TREE_WIDTH - 1;
    const LEAF_LABEL_COLUMN = 7;
    const CHILD_LABEL_COLUMN = 5;
    const MIDDLE = 0.5;
    const TOP_EDGE = 0.1;
    const NODE = "node";

    function backgroundsOf(frame: CellFrame, row: number, from: number, to: number): Set<number> {
        const found = new Set<number>();
        for (let x = from; x < to; x++) {
            const cell = cellAt(frame, x, row);
            found.add(cell.kind === CellKind.Text ? cell.background : TextColor.DEFAULT);
        }
        return found;
    }

    test("an accepted drag tints the hovered row's label onto it, an edge line covers the whole label row on cells, and a refused position draws nothing", () => {
        const presenter = new FrameKeeper();
        const world = new World({platform: new MemoryPlatform()});
        installCellsBackend(world, presenter, CELLS_UI_PASSES);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS]);
        world.resources.getOrCreate(UiTreeSources).add(new NestedTreeSource());
        world.resources.insert(Object.assign(new UiTreeTheme(), {dropOntoBackground: TextColor.GREEN, dropLineColor: TextColor.RED}));
        const em = world.entityManager;
        em.createEntity("camera", [new Camera()]);
        const size = Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width: TREE_WIDTH, height: TREE_HEIGHT});
        em.createEntity("tree", [new UiTreeView(), size, Object.assign(new UiDraggable(), {kind: NODE}), Object.assign(new UiDropTarget(), {accepts: [NODE]})]);
        const input = world.resources.getOrCreate(Input);
        const settled = (...events: readonly InputEvent[]): CellFrame => {
            for (const event of events) input.enqueue(event);
            for (let step = 0; step < SETTLE_STEPS; step++) world.step();
            return presenter.lastFrame!;
        };
        const moveTo = (row: number, fraction: number): InputEvent => ({type: "pointerMove", x: LABEL_X, y: row + fraction, ...NO_MODIFIERS});
        settled();
        settled(moveTo(OTHER_ROW, MIDDLE), {type: "pointerDown", button: PointerButton.Left, x: LABEL_X, y: OTHER_ROW + MIDDLE, ...NO_MODIFIERS});
        const onto = settled(moveTo(LEAF_ROW, MIDDLE));
        expect([backgroundsOf(onto, LEAF_ROW, LEAF_LABEL_COLUMN, CONTENT_RIGHT), backgroundsOf(onto, LEAF_ROW, 0, LEAF_LABEL_COLUMN).has(TextColor.GREEN)]).toEqual([new Set([TextColor.GREEN]), false]);
        const before = settled(moveTo(CHILD_ROW, TOP_EDGE));
        expect([backgroundsOf(before, CHILD_ROW, CHILD_LABEL_COLUMN, CONTENT_RIGHT), backgroundsOf(before, CHILD_ROW, 0, CHILD_LABEL_COLUMN).has(TextColor.RED)]).toEqual([new Set([TextColor.RED]), false]);
        expect(backgroundsOf(before, LEAF_ROW, 0, TREE_WIDTH).has(TextColor.GREEN)).toBe(false);
        const refused = settled(moveTo(HIDDEN_ROW, MIDDLE));
        const drawn = new Set<number>();
        for (let row = 0; row < TREE_HEIGHT; row++) for (const background of backgroundsOf(refused, row, 0, TREE_WIDTH)) drawn.add(background);
        expect([drawn.has(TextColor.GREEN), drawn.has(TextColor.RED)]).toEqual([false, false]);
    });
});
