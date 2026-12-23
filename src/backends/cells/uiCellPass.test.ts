import {describe, expect, test} from "../../engine/testing/harness";
import type {System, SystemCtor} from "../../engine/core";
import type {InputEvent} from "../../engine/input/inputEvent";
import {Key} from "../../engine/input/key";
import {TextColor} from "../../engine/rendering/textColor";
import {
    builtInUiDropdownTheme, builtInUiListTheme, builtInUiModalTheme, builtInUiTooltipTheme, selectListRows, setTreeNodeExpanded,
    UI_BUTTON_SYSTEMS, UI_DRAG_DROP_SYSTEMS, UI_DROPDOWN_SYSTEMS, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_MODAL_SYSTEMS, UI_POPUP_SYSTEMS, UI_TOOLTIP_SYSTEMS, UI_TREE_VIEW_SYSTEMS,
    UiBox, UiButton, UiDisplaySettings, UiDraggable, UiDropdown, UiDropTarget, UiLayout, UiList, UiModal, UiOffset, UiScroll, UiTooltip, UiTreeSources, UiTreeTheme, UiTreeView,
} from "../../engine/ui";
import type {UiTextField} from "../../engine/ui";
import {attachChildren, componentOf, fixedSize, focusOn, pointerAt, stepWith, tapKey} from "../../engine/testing/uiTestRig";
import {colouredText, createClippedField, createTextPanel, NestedTreeSource, RowNumberFillSystem, startLayout} from "../../engine/testing/uiWidgetScenes";
import {CellKind} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import {cellAt, CellScene, screenArea, screenRows} from "./testing/cellScene";

const COLUMNS = 30;
const ROWS = 10;
const REQUESTED_SCALE = 1.5;
const ROUNDED = 1;
const MIDDLE = 0.5;

function sceneWith(...systems: readonly SystemCtor<System>[]): CellScene {
    return new CellScene(COLUMNS, ROWS, [...UI_INPUT_SYSTEMS, ...systems]);
}

function panelFrame(box: Partial<UiBox> = {}, scale?: number): CellFrame {
    const scene = sceneWith();
    createTextPanel(scene.entityManager, box, scale);
    return scene.settle();
}

describe("UiCellPassSystem", () => {
    test("a lone label anchored to a corner or the middle draws in that place of the screen whatever the display scale", () => {
        const label = "FPS 60";
        for (const [anchorX, anchorY] of [[0, 0], [1, 0], [0, 1], [1, 1], [MIDDLE, MIDDLE]]) {
            const scene = sceneWith();
            scene.world.resources.insert(Object.assign(new UiDisplaySettings(), {scale: REQUESTED_SCALE}));
            scene.entityManager.createEntity("fps", [colouredText(label, TextColor.YELLOW), Object.assign(new UiOffset(), {anchorX, anchorY})]);
            const rows = screenRows(scene.settle());
            const row = Math.round(anchorY * (ROWS - 1));
            expect([rows.findIndex(text => text.trim() !== ""), rows[row].indexOf(label), rows.join("").trim()]).toEqual([row, anchorX * (COLUMNS - label.length), label]);
        }
    });

    test("a panel draws its border and its aligned, ellipsised and clipped text over its background, one cell per UI unit whatever the scale", () => {
        const picture = [
            "┌────────┐ ",
            "│Hello   │ ",
            "│   ab   │ ",
            "│abcdefg…│ ",
            "│01234567│ ",
            "└────────┘ ",
        ];
        const frame = panelFrame();
        for (const drawn of [frame, panelFrame({}, REQUESTED_SCALE)]) expect(screenArea(drawn, 0, 0, 11, 6)).toEqual(picture);
        expect(cellAt(frame, 0, 0)).toEqual({glyph: "┌", foreground: TextColor.BRIGHT_WHITE, background: TextColor.BLUE, kind: CellKind.Text});
        expect(cellAt(frame, 1, 1)).toEqual({glyph: "H", foreground: TextColor.YELLOW, background: TextColor.BLUE, kind: CellKind.Text});
        expect(cellAt(frame, 6, 1)).toEqual({glyph: " ", foreground: TextColor.DEFAULT, background: TextColor.BLUE, kind: CellKind.Text});
        expect(cellAt(frame, 10, 4).kind).toBe(CellKind.Background);
    });

    test("each border style has its own box-drawing glyphs, and a corner radius rounds only a single border's corners", () => {
        const styles: readonly (readonly [Partial<UiBox>, string])[] = [
            [{border: "double"}, "╔╗╚╝═║"],
            [{border: "thick"}, "┏┓┗┛━┃"],
            [{border: "single", cornerRadius: ROUNDED}, "╭╮╰╯─│"],
            [{border: "double", cornerRadius: ROUNDED}, "╔╗╚╝═║"],
            [{border: "thick", cornerRadius: ROUNDED}, "┏┓┗┛━┃"],
        ];
        for (const [box, glyphs] of styles) {
            const frame = panelFrame(box);
            expect([[0, 0], [9, 0], [0, 5], [9, 5], [1, 0], [0, 1]].map(([x, y]) => cellAt(frame, x, y).glyph).join("")).toBe(glyphs);
            expect(cellAt(frame, 0, 0).background).toBe(TextColor.BLUE);
        }
    });
});

describe("UiCellPassSystem carets", () => {
    const LAST_GLYPH_COLUMN = 2;
    const AFTER_TEXT_COLUMN = 3;

    function fieldFrame(caretColor: TextColor, keys: readonly InputEvent[], background?: TextColor, clipColumns?: number): CellFrame {
        const scene = sceneWith();
        const field: Partial<UiTextField> = {text: "abc", foreground: TextColor.YELLOW, caretColor};
        const entity = createClippedField(scene.entityManager, field, clipColumns, background);
        focusOn(scene.world, entity);
        stepWith(scene.world, keys);
        return scene.settle();
    }

    test("the caret inverts its cell: the glyph under it in the field's background over the caret colour", () => {
        const frame = fieldFrame(TextColor.WHITE, tapKey(Key.Left), TextColor.BLUE);
        expect(cellAt(frame, LAST_GLYPH_COLUMN, 0)).toEqual({glyph: "c", foreground: TextColor.BLUE, background: TextColor.WHITE, kind: CellKind.Text});
        expect(cellAt(frame, 1, 0)).toEqual({glyph: "b", foreground: TextColor.YELLOW, background: TextColor.BLUE, kind: CellKind.Text});
    });

    test("when the colour under the caret would not read on it, the caret draws its glyph in black or white instead", () => {
        expect(cellAt(fieldFrame(TextColor.WHITE, []), AFTER_TEXT_COLUMN, 0)).toEqual({glyph: " ", foreground: TextColor.BLACK, background: TextColor.WHITE, kind: CellKind.Text});
        expect(cellAt(fieldFrame(TextColor.BLUE, tapKey(Key.Left)), LAST_GLYPH_COLUMN, 0)).toEqual({glyph: "c", foreground: TextColor.WHITE, background: TextColor.BLUE, kind: CellKind.Text});
    });

    test("a field's fill, text and caret are not drawn outside its clip", () => {
        const frame = fieldFrame(TextColor.WHITE, [], TextColor.BLUE, 2);
        expect(screenArea(frame, 0, 0, 4, 1)).toEqual(["ab  "]);
        expect([1, 2, AFTER_TEXT_COLUMN].map(x => cellAt(frame, x, 0).kind)).toEqual([CellKind.Text, CellKind.Background, CellKind.Background]);
    });
});

describe("UiCellPassSystem widgets", () => {
    test("an open dropdown draws its list below it as a bordered, filled box with the selected option highlighted", () => {
        const scene = sceneWith(...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_DROPDOWN_SYSTEMS), em = scene.entityManager;
        const button = Object.assign(new UiButton(), {border: "none", paddingX: 0});
        const quality = em.createEntity("quality", [Object.assign(new UiDropdown(), {options: ["low", "medium", "high"], selected: 1}), button]);
        attachChildren(em, em.createEntity("root", [startLayout()]), [quality]);
        scene.settle();
        focusOn(scene.world, quality);
        stepWith(scene.world, tapKey(Key.Enter));
        const frame = scene.settle();
        expect(screenArea(frame, 0, 0, 10, 6)).toEqual([
            "medium ▾  ",
            "┌────────┐",
            "│ low    │",
            "│ medium │",
            "│ high   │",
            "└────────┘",
        ]);
        const style = builtInUiDropdownTheme(), highlighted = cellAt(frame, 2, 3);
        expect([highlighted.background, highlighted.foreground, cellAt(frame, 2, 4).background]).toEqual([style.highlightBackground, style.highlightForeground, style.popupBackground]);
    });

    function modalFrame(fields: Partial<UiModal>): CellFrame {
        const scene = sceneWith(...UI_MODAL_SYSTEMS), em = scene.entityManager;
        em.createEntity("page", [colouredText("behind the dialog", TextColor.YELLOW)]);
        const dialog = em.createEntity("dialog", [new UiBox(), new UiLayout(), fixedSize(10, 4)]);
        attachChildren(em, dialog, [em.createEntity("question", [colouredText("Sure?", TextColor.WHITE)])]);
        attachChildren(em, em.createEntity("modal", [Object.assign(new UiModal(), fields)]), [dialog]);
        return scene.settle();
    }

    test("a modal draws its dialog centred in the theme style over a see-through backdrop, and a coloured backdrop covers every root below", () => {
        const frame = modalFrame({});
        expect(screenRows(frame)[0].trimEnd()).toBe("behind the dialog");
        expect(screenArea(frame, 10, 3, 10, 4)).toEqual([
            "┌────────┐",
            "│ Sure?  │",
            "│        │",
            "└────────┘",
        ]);
        expect(cellAt(frame, 18, 5).background).toBe(builtInUiModalTheme().background);
        const covered = modalFrame({backdrop: TextColor.BLUE});
        expect([cellAt(covered, 0, 0).glyph, cellAt(covered, 0, 0).background, cellAt(covered, COLUMNS - 1, ROWS - 1).background]).toEqual([" ", TextColor.BLUE, TextColor.BLUE]);
    });

    test("a tooltip draws below its node in the theme colours after the hover delay", () => {
        const scene = sceneWith(...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS), em = scene.entityManager;
        attachChildren(em, em.createEntity("root", [startLayout()]), [em.createEntity("help", [colouredText("help", TextColor.WHITE), Object.assign(new UiTooltip(), {text: "Opens help"})])]);
        scene.settle();
        stepWith(scene.world, [pointerAt("pointerMove", 1, 0)], 0);
        scene.world.step(5000);
        const frame = scene.settle(0);
        expect(screenArea(frame, 0, 1, 12, 1)).toEqual([" Opens help "]);
        const style = builtInUiTooltipTheme(), {background, foreground} = cellAt(frame, 1, 1);
        expect([background, foreground]).toEqual([style.background, style.foreground]);
    });

    test("a scrolled list draws its window of rows inside its border beside the scrollbar, the selected cursor row in the focused theme colours", () => {
        const scene = sceneWith(...UI_LIST_SYSTEMS, RowNumberFillSystem), em = scene.entityManager;
        const list = em.createEntity("names", [Object.assign(new UiList(), {rowCount: 50, selection: "multi"}), fixedSize(12, 6), Object.assign(new UiBox(), {border: "single"})]);
        scene.settle();
        selectListRows(scene.world, list, [11]);
        const scroll = componentOf(em, list, UiScroll);
        scroll.scrollY = 10;
        focusOn(scene.world, list);
        const frame = scene.settle();
        expect(screenArea(frame, 0, 0, 10, 6)).toEqual([
            "┌─────────",
            "│ row 10  ",
            "│ row 11  ",
            "│ row 12  ",
            "│ row 13  ",
            "└─────────",
        ]);
        const style = builtInUiListTheme(), selected = cellAt(frame, 2, 2);
        expect([selected.background, selected.foreground, cellAt(frame, 2, 1).background === selected.background]).toEqual([style.focusedSelectedRowBackground, style.cursorRowForeground, false]);
        expect(new Set([1, 2, 3, 4].map(y => cellAt(frame, 10, y).background))).toEqual(new Set([scroll.trackColor, scroll.thumbColor]));
    });
});

describe("UiCellPassSystem tree views", () => {
    const TREE_COLUMNS = 16;
    const TREE_ROWS = 5;
    const COLLAPSED = false;

    test("a three-level tree indents each row by its depth and draws an open or closed disclosure before every parent in the tree theme's colour", () => {
        const scene = sceneWith(...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS);
        scene.world.resources.getOrCreate(UiTreeSources).add(new NestedTreeSource());
        scene.world.resources.insert(Object.assign(new UiTreeTheme(), {disclosureColor: TextColor.MAGENTA}));
        const view = scene.entityManager.createEntity("tree", [new UiTreeView(), fixedSize(TREE_COLUMNS, TREE_ROWS)]);
        scene.settle();
        setTreeNodeExpanded(scene.world, view, "other", COLLAPSED);
        const frame = scene.settle();
        expect(screenRows(frame).slice(0, 4).map(row => row.trimEnd())).toEqual([" ▾ root", "   ▾ child", "       leaf", " ▸ other"]);
        expect([[1, 0], [3, 1], [1, 3], [3, 0]].map(([x, y]) => cellAt(frame, x, y).foreground === TextColor.MAGENTA)).toEqual([true, true, true, false]);
    });

    function columnsIn(frame: CellFrame, background: TextColor): string[] {
        return Array.from({length: TREE_ROWS}, (_, y) => Array.from({length: TREE_COLUMNS}, (_, x) => {
            const cell = cellAt(frame, x, y);
            return cell.kind === CellKind.Text && cell.background === background ? "#" : ".";
        }).join(""));
    }

    test("an accepted drag tints the hovered row's label onto it, an edge line covers the whole label row on cells, and a refused position draws nothing", () => {
        const scene = sceneWith(...UI_LIST_SYSTEMS, ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS);
        scene.world.resources.getOrCreate(UiTreeSources).add(new NestedTreeSource());
        scene.world.resources.insert(Object.assign(new UiTreeTheme(), {dropOntoBackground: TextColor.GREEN, dropLineColor: TextColor.RED}));
        scene.entityManager.createEntity("tree", [new UiTreeView(), fixedSize(TREE_COLUMNS, TREE_ROWS), Object.assign(new UiDraggable(), {kind: "node"}), Object.assign(new UiDropTarget(), {accepts: ["node"]})]);
        const settledAfter = (...events: readonly InputEvent[]): CellFrame => {
            stepWith(scene.world, events);
            return scene.settle();
        };
        const undrawn = ".".repeat(TREE_COLUMNS), blank = [undrawn, undrawn, undrawn, undrawn, undrawn];
        settledAfter();
        settledAfter(pointerAt("pointerMove", 8, 3.5), pointerAt("pointerDown", 8, 3.5));
        const onto = settledAfter(pointerAt("pointerMove", 8, 2.5));
        expect(columnsIn(onto, TextColor.GREEN)).toEqual([undrawn, undrawn, ".......########.", undrawn, undrawn]);
        const before = settledAfter(pointerAt("pointerMove", 8, 1.1));
        expect(columnsIn(before, TextColor.RED)).toEqual([undrawn, ".....##########.", undrawn, undrawn, undrawn]);
        expect(columnsIn(before, TextColor.GREEN)).toEqual(blank);
        const refused = settledAfter(pointerAt("pointerMove", 8, 4.5));
        expect([columnsIn(refused, TextColor.GREEN), columnsIn(refused, TextColor.RED)]).toEqual([blank, blank]);
    });
});
