import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {FAKE_TEXT_METRICS, fakeAdvanceOf} from "../../testing/fakeTextMetrics";
import {createSystems, EntityQuery, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {contextMenuOn} from "./uiContextMenuKeys";
import {UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_FONT_TEXT, UI_DRAW_TEXT, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiMenu} from "./uiMenu";
import {MENU_CHECK_GAP_COLUMNS, MENU_SHORTCUT_GAP_COLUMNS, MENU_SUBMENU_GAP_COLUMNS} from "./uiMenuColumns";
import {checkboxMenuItem, menuItem, submenuItem, UI_MENU_SEPARATOR} from "./uiMenuItem";
import type {UiMenuItem} from "./uiMenuItem";
import {openUiContextMenu} from "./uiMenuPopup";
import {UiMenuRow} from "./uiMenuRow";
import {UiMenuState} from "./uiMenuState";
import {MENU_HOVER_OPEN_DELAY_MS} from "./uiMenuSystem";
import {UI_MENU_SYSTEMS} from "./uiMenuSystems";
import {DEFAULT_MENU_CHECK_GLYPH, DEFAULT_MENU_SEPARATOR_GLYPH, DEFAULT_MENU_SUBMENU_GLYPH, UI_MENU_CHECK_INDENTS, UI_MENU_SHORTCUT_LAYOUTS, UiMenuTheme} from "./uiMenuTheme";
import {UiPopup} from "../popup/uiPopup";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupDismissSystem";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiScale} from "../node/uiScale";
import {UiText} from "../node/uiText";
import {UI_TOOLTIP_SYSTEMS} from "../popup/uiTooltipSystem";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const MENU_X = 4;
const MENU_Y = 2;
const EMPTY_X = 55;
const EMPTY_Y = 18;
const SHORT_MS = 16;
const TOOLTIP_WAIT_MS = 2000;
const DOUBLE_SCALE = 2;
const ROW_PADDING_COLUMNS = 1;
const PADDED_SIDES = 2;
const TYPE_AHEAD_PAUSE_MS = 1000;
const CUT = 0, COPY = 1, PASTE = 2, SEPARATOR = 3, WRAP = 4, MORE = 5;
const ONE = 0, DEEPER = 1;
const PASTE_REASON = "Nothing to paste";
const POPUP_PADDING_X = 0.5;
const POPUP_PADDING_Y = 0.25;
const ROW_CORNER_RADIUS = 0.25;
const ROW_PADDING_Y = 0.25;
const SEPARATOR_ROWS = 0.5;
const SEPARATOR_LINE_ROWS = 0.125;
const SEPARATOR_RGB = 0x243041;
const TEXT_ROW = 1;
const HALF = 0.5;
const ROW_SHORTCUT_GAP = 3;
const WIDE_MENU_UNITS = 20;
const WIDER_MENU_UNITS = 24;

const DEEPER_ITEMS: readonly UiMenuItem[] = [menuItem("deep", "Deep")];
const MORE_ITEMS: readonly UiMenuItem[] = [menuItem("one", "One"), submenuItem("deeper", "Deeper", DEEPER_ITEMS)];
const ITEMS: readonly UiMenuItem[] = [
    menuItem("cut", "Cut", {shortcut: "Ctrl+X"}),
    menuItem("copy", "Copy", {shortcut: "Ctrl+C"}),
    menuItem("paste", "Paste", {disabled: true, disabledReason: PASTE_REASON}),
    UI_MENU_SEPARATOR,
    checkboxMenuItem("wrap", "Wrap", true),
    submenuItem("more", "More", MORE_ITEMS),
];

interface DrawnText {
    readonly x: number;
    readonly y: number;
    readonly text: string;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function tap(key: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...modifiers}, {type: "keyUp", key, ...modifiers}];
}

function pointer(type: "pointerDown" | "pointerUp", x: number, y: number, button: PointerButton = PointerButton.Left): InputEvent {
    return {type, button, x, y, ...NO_MODIFIERS};
}

function moveTo(x: number, y: number): InputEvent {
    return {type: "pointerMove", x, y, ...NO_MODIFIERS};
}

function textsOf(list: UiDrawList, kind: number = UI_DRAW_TEXT): DrawnText[] {
    const texts: DrawnText[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== kind) continue;
        const start = list.glyphStarts[command];
        const glyphs = Array.from(list.glyphs.subarray(start, start + list.glyphCounts[command]));
        const base = command * UI_DRAW_FLOATS;
        texts.push({x: list.geometry[base + UI_DRAW_X], y: list.geometry[base + UI_DRAW_Y], text: String.fromCodePoint(...glyphs)});
    }
    return texts;
}

describe("UiMenuSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let target: Entity;
    let other: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        return frameAfter(SHORT_MS, ...events);
    }

    function frameAfter(deltaMs: number, ...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step(deltaMs);
        return world.resources.get(UiEvents).events.flatMap(event => {
            if (event.type === "choose") return [`choose ${entityManager.nameOf(event.target)} ${event.id}`];
            if (event.type === "cancel") return [`cancel ${nameOf(event.target)}`];
            return [];
        });
    }

    const menuNames = new Map<Entity, string>();

    function nameOf(entity: Entity): string {
        if (entity === NULL_ENTITY) return "none";
        const menu = entityManager.exists(entity) ? entityManager.getComponent<UiMenu>(entity, UiMenu) : undefined;
        if (menu === undefined) return menuNames.get(entity) ?? entityManager.nameOf(entity) ?? String(entity);
        const name = `menu[${menu.items.map(item => item.label).filter(label => label.length > 0).join(",")}]`;
        menuNames.set(entity, name);
        return name;
    }

    function focused(): string {
        const entity = world.resources.get(UiFocus).focused;
        const row = entity === NULL_ENTITY ? undefined : entityManager.getComponent<UiMenuRow>(entity, UiMenuRow);
        return nameOf(row === undefined ? entity : row.menu);
    }

    function focusedRow(): Entity {
        return world.resources.get(UiFocus).focused;
    }

    function openMenus(): string[] {
        const found: string[] = [];
        menus.stream({read: {menu: UiMenu}}, {includeEntity: true}).consume(({entity}) => {
            found.push(nameOf(entity));
        });
        return found;
    }

    let menus: EntityQuery<[typeof UiMenu]>;

    function open(items: readonly UiMenuItem[] = ITEMS, x = MENU_X, y = MENU_Y): Entity {
        world.resources.getOrCreate(UiFocus).focus(target);
        const menu = openUiContextMenu(world, target, items, x, y);
        world.step(SHORT_MS);
        world.step(SHORT_MS);
        return menu;
    }

    function stateOf(menu: Entity): UiMenuState {
        return component(entityManager, menu, UiMenuState);
    }

    function highlighted(menu: Entity): number {
        return stateOf(menu).highlighted;
    }

    function submenuOf(menu: Entity): Entity {
        return stateOf(menu).submenu;
    }

    function rowOf(menu: Entity, index: number): Entity {
        return stateOf(menu).rows[index];
    }

    function centreOf(entity: Entity): [number, number] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
    }

    function hover(entity: Entity, deltaMs = SHORT_MS): string[] {
        const [x, y] = centreOf(entity);
        return frameAfter(deltaMs, moveTo(x, y));
    }

    function click(entity: Entity): string[] {
        const [x, y] = centreOf(entity);
        return frame(moveTo(x, y), pointer("pointerDown", x, y), pointer("pointerUp", x, y));
    }

    function drawn(): DrawnText[] {
        world.step(SHORT_MS);
        return textsOf(world.resources.get(UiDrawList));
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        menus = new EntityQuery(world, [UiMenu]);
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_MENU_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        target = entityManager.createEntity("target", [Object.assign(new UiText(), {text: "target"}), new UiInteractable(), new UiFocusable()]);
        other = entityManager.createEntity("other", [Object.assign(new UiText(), {text: "other"}), new UiInteractable(), new UiFocusable()]);
        const root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start"})]);
        entityManager.addComponent(root, new Children(target, other));
        entityManager.addComponent(target, new Parent(root));
        entityManager.addComponent(other, new Parent(root));
        world.step(SHORT_MS);
    });

    test("a context menu opens at its point with nothing highlighted and takes focus", () => {
        const menu = open();
        const rect = component(entityManager, menu, UiRect);
        expect([rect.x, rect.y, highlighted(menu), focused(), openMenus()]).toEqual([MENU_X, MENU_Y, NO_ROW_INDEX, nameOf(menu), [nameOf(menu)]]);
        expect(component(entityManager, menu, UiPopup).anchor).toBe(NULL_ENTITY);
    });

    test("a context menu holds focus from the moment it opens, so Tab before it is laid out stays in it instead of walking the page", () => {
        world.resources.getOrCreate(UiFocus).focus(target);
        world.step(SHORT_MS);
        const menu = openUiContextMenu(world, target, ITEMS, MENU_X, MENU_Y);
        frame(...tap(Key.Tab));
        expect([focused(), input.keyboardClaimed, openMenus()]).toEqual([nameOf(menu), true, [nameOf(menu)]]);
    });

    test("an open menu takes a theme edit on the next frame: its box and border as well as its rows", () => {
        const menu = open();
        const theme = world.resources.insert(new UiMenuTheme());
        Object.assign(theme, {background: TextColor.BLUE, border: "double", borderColor: TextColor.YELLOW, foreground: TextColor.CYAN});
        world.step(SHORT_MS);
        const box = component(entityManager, menu, UiBox);
        expect([box.background, box.border, box.borderColor, component(entityManager, rowOf(menu, 0), UiText).foreground])
            .toEqual([TextColor.BLUE, "double", TextColor.YELLOW, TextColor.CYAN]);
    });

    test("the theme's row padding pads every item row, separator rows take the theme's height, and an empty separator glyph draws a centred line", () => {
        Object.assign(world.resources.insert(new UiMenuTheme()), {border: "none", rowPaddingY: ROW_PADDING_Y, separatorRows: SEPARATOR_ROWS, separatorGlyph: "",
            separatorLineRows: SEPARATOR_LINE_ROWS, separatorColor: TextColor.packedRgb(SEPARATOR_RGB)});
        const menu = open();
        const heights = stateOf(menu).rows.map(row => component(entityManager, row, UiRect).height);
        expect(heights).toEqual(ITEMS.map((_item, index) => index === SEPARATOR ? SEPARATOR_ROWS : TEXT_ROW + PADDED_SIDES * ROW_PADDING_Y));
        const cut = component(entityManager, rowOf(menu, CUT), UiRect);
        expect(textsOf(world.resources.get(UiDrawList)).find(text => text.text === "Cut")?.y).toBe(cut.y + ROW_PADDING_Y);
        const separator = component(entityManager, rowOf(menu, SEPARATOR), UiRect), list = world.resources.get(UiDrawList);
        const lines: number[] = [];
        for (let command = 0; command < list.count; command++) {
            if (list.kinds[command] === UI_DRAW_FILL && list.colors[command] === TextColor.packedRgb(SEPARATOR_RGB)) lines.push(list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_Y]);
        }
        expect(lines).toEqual([separator.y + (SEPARATOR_ROWS - SEPARATOR_LINE_ROWS) * HALF]);
    });

    test("the theme's popup padding insets the rows from the popup's edge, and its row corner radius rounds every row", () => {
        Object.assign(world.resources.insert(new UiMenuTheme()), {border: "none", popupPaddingX: POPUP_PADDING_X, popupPaddingY: POPUP_PADDING_Y, rowCornerRadius: ROW_CORNER_RADIUS});
        const menu = open();
        const popup = component(entityManager, menu, UiRect), firstRow = component(entityManager, rowOf(menu, CUT), UiRect);
        expect([firstRow.x - popup.x, firstRow.y - popup.y, popup.x + popup.width - (firstRow.x + firstRow.width)]).toEqual([POPUP_PADDING_X, POPUP_PADDING_Y, POPUP_PADDING_X]);
        expect(stateOf(menu).rows.map(row => component(entityManager, row, UiBox).cornerRadius)).toEqual(ITEMS.map(() => ROW_CORNER_RADIUS));
    });

    test("rows show labels after a check column, a check mark on checked items, shortcuts against the arrow column, the arrow on submenus and a separator line", () => {
        const menu = open();
        const texts = drawn();
        const rowTexts = (index: number) => {
            const rect = component(entityManager, rowOf(menu, index), UiRect);
            return texts.filter(text => text.y === rect.y).map(text => [text.text, text.x - rect.x]);
        };
        const content = component(entityManager, rowOf(menu, CUT), UiRect).width - ROW_PADDING_COLUMNS * PADDED_SIDES;
        const labelX = ROW_PADDING_COLUMNS + DEFAULT_MENU_CHECK_GLYPH.length + MENU_CHECK_GAP_COLUMNS;
        const arrowX = ROW_PADDING_COLUMNS + content - DEFAULT_MENU_SUBMENU_GLYPH.length;
        const shortcutX = arrowX - MENU_SUBMENU_GAP_COLUMNS - "Ctrl+X".length;
        expect(rowTexts(CUT).sort()).toEqual([["Ctrl+X", shortcutX], ["Cut", labelX]]);
        expect(rowTexts(WRAP).sort()).toEqual([["Wrap", labelX], [DEFAULT_MENU_CHECK_GLYPH, ROW_PADDING_COLUMNS]]);
        expect(rowTexts(MORE).sort()).toEqual([["More", labelX], [DEFAULT_MENU_SUBMENU_GLYPH, arrowX]]);
        expect(rowTexts(SEPARATOR)).toEqual([[DEFAULT_MENU_SEPARATOR_GLYPH.repeat(content), ROW_PADDING_COLUMNS]]);
        const widest = "Paste".length + MENU_SHORTCUT_GAP_COLUMNS + "Ctrl+X".length + MENU_SUBMENU_GAP_COLUMNS + DEFAULT_MENU_SUBMENU_GLYPH.length;
        expect(content).toBe(labelX - ROW_PADDING_COLUMNS + widest);
    });

    test("with the row check indent only checkable rows leave room for the check mark, and the menu fits its rows without the room on the others", () => {
        Object.assign(world.resources.insert(new UiMenuTheme()), {checkIndent: UI_MENU_CHECK_INDENTS.row});
        const menu = open();
        const texts = drawn();
        const rowTexts = (index: number) => {
            const rect = component(entityManager, rowOf(menu, index), UiRect);
            return texts.filter(text => text.y === rect.y).map(text => [text.text, text.x - rect.x]);
        };
        const checkColumns = DEFAULT_MENU_CHECK_GLYPH.length + MENU_CHECK_GAP_COLUMNS;
        expect([rowTexts(CUT).find(([text]) => text === "Cut"), rowTexts(MORE).find(([text]) => text === "More")]).toEqual([["Cut", ROW_PADDING_COLUMNS], ["More", ROW_PADDING_COLUMNS]]);
        expect(rowTexts(WRAP).sort()).toEqual([["Wrap", ROW_PADDING_COLUMNS + checkColumns], [DEFAULT_MENU_CHECK_GLYPH, ROW_PADDING_COLUMNS]]);
        const trailing = MENU_SHORTCUT_GAP_COLUMNS + "Ctrl+X".length + MENU_SUBMENU_GAP_COLUMNS + DEFAULT_MENU_SUBMENU_GLYPH.length;
        const content = component(entityManager, rowOf(menu, CUT), UiRect).width - ROW_PADDING_COLUMNS * PADDED_SIDES;
        expect(content).toBe(Math.max("Paste".length, checkColumns + "Wrap".length) + trailing);
    });

    test("with the row shortcut layout each row is its label, a gap and its own right-aligned shortcut or arrow, and the menu fits the widest such row", () => {
        Object.assign(world.resources.insert(new UiMenuTheme()), {shortcutLayout: UI_MENU_SHORTCUT_LAYOUTS.row, shortcutGap: ROW_SHORTCUT_GAP, checkIndent: UI_MENU_CHECK_INDENTS.row});
        const menu = open([menuItem("cut", "Cut", {shortcut: "Ctrl+X"}), menuItem("project", "Project Settings"), submenuItem("more", "More", MORE_ITEMS)]);
        const texts = drawn();
        const trailing = [0, 1, 2].map(index => component(entityManager, rowOf(menu, index), UiText).trailingColumns);
        expect(trailing).toEqual([ROW_SHORTCUT_GAP + "Ctrl+X".length, 0, ROW_SHORTCUT_GAP + DEFAULT_MENU_SUBMENU_GLYPH.length]);
        const rect = component(entityManager, rowOf(menu, 0), UiRect);
        const content = rect.width - ROW_PADDING_COLUMNS * PADDED_SIDES;
        expect(content).toBe(Math.max("Cut".length + ROW_SHORTCUT_GAP + "Ctrl+X".length, "Project Settings".length, "More".length + ROW_SHORTCUT_GAP + DEFAULT_MENU_SUBMENU_GLYPH.length));
        const rowTexts = (index: number) => {
            const row = component(entityManager, rowOf(menu, index), UiRect);
            return texts.filter(text => text.y === row.y).map(text => [text.text, text.x - row.x]).sort();
        };
        const right = ROW_PADDING_COLUMNS + content;
        expect(rowTexts(0)).toEqual([["Ctrl+X", right - "Ctrl+X".length], ["Cut", ROW_PADDING_COLUMNS]]);
        expect(rowTexts(2)).toEqual([["More", ROW_PADDING_COLUMNS], [DEFAULT_MENU_SUBMENU_GLYPH, right - DEFAULT_MENU_SUBMENU_GLYPH.length]]);
    });

    test("a popup minimum width widens a narrow menu and follows the theme", () => {
        const theme = Object.assign(world.resources.insert(new UiMenuTheme()), {popupMinWidth: WIDE_MENU_UNITS});
        const menu = open([menuItem("cut", "Cut")]);
        drawn();
        expect(component(entityManager, menu, UiRect).width).toBe(WIDE_MENU_UNITS);
        theme.popupMinWidth = WIDER_MENU_UNITS;
        drawn();
        expect(component(entityManager, menu, UiRect).width).toBe(WIDER_MENU_UNITS);
    });

    test("under proportional text metrics shortcuts end against the arrow column by their advances and the menu fits the widest", () => {
        world.resources.getOrCreate(UiLayoutHooks).text = FAKE_TEXT_METRICS;
        const wideShortcut = "Ctrl+W", narrowShortcut = "i";
        const menu = open([menuItem("cut", "Cut", {shortcut: wideShortcut}), menuItem("thin", "iii", {shortcut: narrowShortcut}), submenuItem("more", "More", MORE_ITEMS)]);
        drawn();
        const fontTexts = textsOf(world.resources.get(UiDrawList), UI_DRAW_FONT_TEXT);
        const widthOf = (text: string) => Array.from(text).reduce((sum, glyph) => sum + fakeAdvanceOf(glyph.codePointAt(0)!), 0);
        const rect = component(entityManager, rowOf(menu, 0), UiRect);
        const content = rect.width - ROW_PADDING_COLUMNS * PADDED_SIDES;
        const shortcutEnd = rect.x + ROW_PADDING_COLUMNS + content - DEFAULT_MENU_SUBMENU_GLYPH.length - MENU_SUBMENU_GAP_COLUMNS;
        const shortcutXs = [wideShortcut, narrowShortcut].map(shortcut => fontTexts.find(text => text.text === shortcut)!.x);
        expect(shortcutXs).toEqual([shortcutEnd - widthOf(wideShortcut), shortcutEnd - widthOf(narrowShortcut)]);
        expect(content).toBe(widthOf("More") + MENU_SHORTCUT_GAP_COLUMNS + widthOf(wideShortcut) + MENU_SUBMENU_GAP_COLUMNS + DEFAULT_MENU_SUBMENU_GLYPH.length);
    });

    test("an open menu's rows refit their shortcut column when the text metrics change", () => {
        const shortcut = "WWi";
        const menu = open([menuItem("cut", "Cut", {shortcut}), menuItem("copy", "Copy")]);
        const trailing = () => [CUT, COPY].map(index => component(entityManager, rowOf(menu, index), UiText).trailingColumns);
        expect(trailing()).toEqual([MENU_SHORTCUT_GAP_COLUMNS + shortcut.length, MENU_SHORTCUT_GAP_COLUMNS + shortcut.length]);
        world.resources.getOrCreate(UiLayoutHooks).text = FAKE_TEXT_METRICS;
        drawn();
        const shortcutUnits = Array.from(shortcut).reduce((sum, glyph) => sum + fakeAdvanceOf(glyph.codePointAt(0)!), 0);
        expect(trailing()).toEqual([MENU_SHORTCUT_GAP_COLUMNS + shortcutUnits, MENU_SHORTCUT_GAP_COLUMNS + shortcutUnits]);
    });

    test("Down and Up wrap and skip separators, Home and End jump, and a disabled item takes the highlight", () => {
        const menu = open();
        const steps: number[] = [];
        for (const key of [Key.Down, Key.Down, Key.Down, Key.Down, Key.Down, Key.Down, Key.Up, Key.Up, Key.End, Key.Home, Key.Up]) {
            frame(...tap(key));
            steps.push(highlighted(menu));
        }
        expect(steps).toEqual([CUT, COPY, PASTE, WRAP, MORE, CUT, MORE, WRAP, MORE, CUT, MORE]);
    });

    test("Enter on a leaf emits choose with its id on the owner, closes the menu and hands focus back to where it was", () => {
        const menu = open();
        frame(...tap(Key.Down), ...tap(Key.Down));
        expect(frame(...tap(Key.Enter))).toEqual(["choose target copy"]);
        frame();
        expect([entityManager.exists(menu), focused()]).toEqual([false, "target"]);
    });

    test("Enter or Space on a disabled item does nothing and keeps the menu open", () => {
        const menu = open();
        frame(...tap(Key.End), ...tap(Key.Up), ...tap(Key.Up));
        expect(highlighted(menu)).toBe(PASTE);
        expect([...frame(...tap(Key.Enter)), ...frame(...tap(Key.Space))]).toEqual([]);
        expect([entityManager.exists(menu), focused()]).toEqual([true, nameOf(menu)]);
    });

    test("Esc closes the menu without a choice: cancel on its popup, focus back to where it was", () => {
        const menu = open();
        const name = nameOf(menu);
        expect(frame(...tap(Key.Escape))).toEqual([`cancel ${name}`]);
        frame();
        expect([entityManager.exists(menu), focused()]).toEqual([false, "target"]);
    });

    test("Right on a submenu item opens it right of the item with its first item highlighted and focus inside; Left and Esc close one level", () => {
        const menu = open();
        frame(...tap(Key.End));
        frame(...tap(Key.Right));
        frame();
        const more = submenuOf(menu);
        const moreRect = component(entityManager, more, UiRect), anchorRect = component(entityManager, rowOf(menu, MORE), UiRect);
        const firstRowRect = component(entityManager, rowOf(more, ONE), UiRect);
        expect([moreRect.x, firstRowRect.y, highlighted(more), focused()]).toEqual([anchorRect.x + anchorRect.width, anchorRect.y, ONE, nameOf(more)]);
        frame(...tap(Key.Down), ...tap(Key.Enter));
        frame();
        const deeper = submenuOf(more);
        expect([highlighted(deeper), focused(), openMenus().length]).toEqual([0, nameOf(deeper), 3]);
        expect(frame(...tap(Key.Left))).toEqual([`cancel ${nameOf(deeper)}`]);
        expect([focused(), submenuOf(more), highlighted(more)]).toEqual([nameOf(more), NULL_ENTITY, DEEPER]);
        expect(frame(...tap(Key.Escape))).toEqual([`cancel ${nameOf(more)}`]);
        expect([focused(), entityManager.exists(menu), submenuOf(menu)]).toEqual([nameOf(menu), true, NULL_ENTITY]);
    });

    test("Right on a leaf and Left on the top level of a context menu do nothing", () => {
        const menu = open();
        frame(...tap(Key.Down));
        expect([...frame(...tap(Key.Right)), ...frame(...tap(Key.Left))]).toEqual([]);
        expect([openMenus(), focused(), highlighted(menu)]).toEqual([[nameOf(menu)], nameOf(menu), CUT]);
    });

    test("typing highlights the next label starting with the typed text, skipping separators", () => {
        const menu = open();
        frame({type: "text", text: "c"});
        expect(highlighted(menu)).toBe(CUT);
        frame({type: "text", text: "c"});
        expect(highlighted(menu)).toBe(COPY);
        frameAfter(TYPE_AHEAD_PAUSE_MS);
        frame({type: "text", text: "w"});
        expect(highlighted(menu)).toBe(WRAP);
    });

    test("choosing in a nested submenu emits once on the owner and closes the whole chain", () => {
        const menu = open();
        frame(...tap(Key.End), ...tap(Key.Enter));
        frame();
        const more = submenuOf(menu);
        frame(...tap(Key.End), ...tap(Key.Right));
        frame();
        const deeper = submenuOf(more);
        expect(frame(...tap(Key.Enter))).toEqual(["choose target deep"]);
        frame();
        expect([entityManager.exists(menu), entityManager.exists(more), entityManager.exists(deeper), focused()]).toEqual([false, false, false, "target"]);
    });

    test("hovering highlights; a hovered submenu item opens its submenu only after the delay, and hovering another item closes it after the delay", () => {
        const menu = open();
        hover(rowOf(menu, COPY));
        expect(highlighted(menu)).toBe(COPY);
        hover(rowOf(menu, MORE));
        frameAfter(MENU_HOVER_OPEN_DELAY_MS / 2);
        expect([highlighted(menu), submenuOf(menu)]).toEqual([MORE, NULL_ENTITY]);
        frameAfter(MENU_HOVER_OPEN_DELAY_MS / 2);
        frame();
        const more = submenuOf(menu);
        expect([entityManager.exists(more), highlighted(more), focused()]).toEqual([true, NO_ROW_INDEX, nameOf(menu)]);
        hover(rowOf(menu, CUT));
        expect(entityManager.exists(more)).toBe(true);
        expect(frameAfter(MENU_HOVER_OPEN_DELAY_MS)).toEqual([]);
        frame();
        expect([entityManager.exists(more), submenuOf(menu)]).toEqual([false, NULL_ENTITY]);
    });

    test("moving into an open submenu keeps it open and moves focus there", () => {
        const menu = open();
        click(rowOf(menu, MORE));
        frame();
        const more = submenuOf(menu);
        expect([entityManager.exists(more), focused()]).toEqual([true, nameOf(menu)]);
        hover(rowOf(more, ONE));
        frameAfter(MENU_HOVER_OPEN_DELAY_MS * 2);
        expect([entityManager.exists(more), highlighted(more), focused()]).toEqual([true, ONE, nameOf(more)]);
    });

    test("a click on a leaf chooses, a click on a disabled item or a separator keeps the menu open", () => {
        const menu = open();
        expect([...click(rowOf(menu, PASTE)), ...click(rowOf(menu, SEPARATOR))]).toEqual([]);
        expect(entityManager.exists(menu)).toBe(true);
        expect(click(rowOf(menu, WRAP))).toEqual(["choose target wrap"]);
        frame();
        expect(entityManager.exists(menu)).toBe(false);
    });

    function shownTooltips(): string[] {
        const shown: string[] = [];
        new EntityQuery(world, [UiPopup, UiText]).stream({read: {popup: UiPopup, text: UiText}}).consume(({popup, text}) => {
            shown.push(`${text.text} under ${entityManager.getComponent<UiText>(popup.anchor, UiText)?.text ?? nameOf(popup.anchor)}`);
        });
        return shown;
    }

    function waitForTooltip(): string[] {
        frameAfter(TOOLTIP_WAIT_MS);
        frame();
        return shownTooltips();
    }

    test("hovering a disabled item shows its reason as a tooltip", () => {
        const menu = open();
        hover(rowOf(menu, PASTE));
        expect(waitForTooltip()).toEqual([`${PASTE_REASON} under Paste`]);
    });

    test("a keyboard highlight on a disabled item shows its reason under the item after the tooltip delay, and moving the highlight hides it", () => {
        const twoDisabled = [menuItem("a", "Alpha", {disabled: true, disabledReason: "no alpha"}), menuItem("b", "Beta", {disabled: true, disabledReason: "no beta"}), menuItem("c", "Gamma")];
        open(twoDisabled);
        frame(...tap(Key.Down));
        expect(shownTooltips()).toEqual([]);
        expect(waitForTooltip()).toEqual(["no alpha under Alpha"]);
        frame(...tap(Key.Down));
        frame();
        expect(shownTooltips()).toEqual([]);
        expect(waitForTooltip()).toEqual(["no beta under Beta"]);
        frame(...tap(Key.Down));
        expect(waitForTooltip()).toEqual([]);
    });

    test("the keyboard reason tooltip goes when the menu closes or a submenu opens over it", () => {
        const menu = open();
        frame(...tap(Key.Down), ...tap(Key.Down), ...tap(Key.Down));
        expect(waitForTooltip()).toEqual([`${PASTE_REASON} under Paste`]);
        click(rowOf(menu, MORE));
        frame();
        expect([entityManager.exists(submenuOf(menu)), shownTooltips()]).toEqual([true, []]);
        frame(...tap(Key.Up), ...tap(Key.Up));
        expect(waitForTooltip()).toEqual([`${PASTE_REASON} under Paste`]);
        frame(...tap(Key.Escape));
        frame();
        expect(shownTooltips()).toEqual([]);
    });

    function replaceItems(menu: Entity, items: readonly UiMenuItem[]): void {
        component(entityManager, menu, UiMenu).items = items;
        frame();
        frame();
    }

    function rowTexts(menu: Entity): string[] {
        return stateOf(menu).rows.map(row => component(entityManager, row, UiText).text);
    }

    test("new items on an open menu rebuild its rows in place, reusing rows, and keep the highlight on the same item id", () => {
        const menu = open();
        frame(...tap(Key.Down), ...tap(Key.Down));
        const rowsBefore = [...stateOf(menu).rows];
        replaceItems(menu, [menuItem("undo", "Undo"), ITEMS[COPY], ITEMS[CUT]]);
        expect([rowTexts(menu), highlighted(menu), focusedRow()]).toEqual([["Undo", "Copy", "Cut"], 1, rowOf(menu, 1)]);
        expect(stateOf(menu).rows).toEqual(rowsBefore.slice(0, 3));
        expect(rowsBefore.slice(3).map(row => entityManager.exists(row))).toEqual([false, false, false]);
        replaceItems(menu, [...ITEMS, menuItem("extra", "Extra")]);
        expect([rowTexts(menu).length, highlighted(menu), entityManager.exists(rowOf(menu, ITEMS.length))]).toEqual([ITEMS.length + 1, COPY, true]);
    });

    test("a highlight whose item is gone is clamped to the last row, stepping off a separator", () => {
        const menu = open();
        frame(...tap(Key.End));
        replaceItems(menu, [ITEMS[CUT], ITEMS[COPY], UI_MENU_SEPARATOR]);
        expect(highlighted(menu)).toBe(CUT);
        frame(...tap(Key.Down));
        replaceItems(menu, [menuItem("x", "X"), menuItem("y", "Y")]);
        expect(highlighted(menu)).toBe(1);
    });

    test("a check mark, a newly disabled item and a new shortcut show while the menu stays open", () => {
        const menu = open([checkboxMenuItem("wrap", "Wrap", false), menuItem("save", "Save")]);
        const rowY = component(entityManager, rowOf(menu, 0), UiRect).y;
        expect(drawn().filter(text => text.y === rowY).map(text => text.text)).toEqual(["Wrap"]);
        replaceItems(menu, [checkboxMenuItem("wrap", "Wrap", true), menuItem("save", "Save", {shortcut: "Ctrl+S", disabled: true, disabledReason: "Read only"})]);
        expect(drawn().filter(text => text.y === rowY).map(text => text.text).sort()).toEqual(["Wrap", DEFAULT_MENU_CHECK_GLYPH]);
        frame(...tap(Key.Down), ...tap(Key.Down));
        expect([waitForTooltip(), frame(...tap(Key.Enter))]).toEqual([["Read only under Save"], []]);
    });

    test("an open submenu follows new items for its opener, and closes when the opener goes or stops being a submenu", () => {
        const menu = open();
        frame(...tap(Key.End), ...tap(Key.Right));
        frame();
        const more = submenuOf(menu);
        replaceItems(menu, [submenuItem("more", "More", [menuItem("two", "Two")]), ...ITEMS.slice(CUT, MORE)]);
        expect([submenuOf(menu), highlighted(menu), rowTexts(more), focused()]).toEqual([more, 0, ["Two"], nameOf(more)]);
        expect(component(entityManager, more, UiPopup).anchor).toBe(rowOf(menu, 0));
        replaceItems(menu, [menuItem("more", "More"), ITEMS[CUT]]);
        expect([entityManager.exists(more), submenuOf(menu), focused()]).toEqual([false, NULL_ENTITY, nameOf(menu)]);
        frame(...tap(Key.Right));
        frame();
        expect(submenuOf(menu)).toBe(NULL_ENTITY);
    });

    test("a submenu closes when its opener's item disappears", () => {
        const menu = open();
        frame(...tap(Key.End), ...tap(Key.Right));
        frame();
        const more = submenuOf(menu);
        replaceItems(menu, ITEMS.slice(CUT, MORE));
        expect([entityManager.exists(more), focused(), highlighted(menu)]).toEqual([false, nameOf(menu), WRAP]);
    });

    test("a submenu that would run off the bottom shifts up to stay on screen, and one with no room on the right opens to the left", () => {
        const menuHeight = ITEMS.length + PADDED_SIDES;
        const menu = open(ITEMS, SCREEN_WIDTH, SCREEN_HEIGHT - menuHeight);
        frame(...tap(Key.End), ...tap(Key.Right));
        frame();
        const more = submenuOf(menu);
        const moreRect = component(entityManager, more, UiRect), anchorRect = component(entityManager, rowOf(menu, MORE), UiRect);
        expect([moreRect.y + moreRect.height, moreRect.x + moreRect.width]).toEqual([SCREEN_HEIGHT, anchorRect.x]);
        expect(component(entityManager, rowOf(more, ONE), UiRect).y < anchorRect.y).toBe(true);
    });

    test("a press outside closes the whole chain, deepest first, and the press still lands", () => {
        const menu = open();
        frame(...tap(Key.End), ...tap(Key.Right));
        frame();
        const more = submenuOf(menu);
        const [x, y] = centreOf(other);
        const events = frame(moveTo(x, y), pointer("pointerDown", x, y), pointer("pointerUp", x, y));
        expect(events).toEqual([`cancel ${nameOf(more)}`, `cancel ${nameOf(menu)}`]);
        frame();
        expect([entityManager.exists(menu), entityManager.exists(more), focused()]).toEqual([false, false, "other"]);
    });

    test("a menu whose owner is destroyed closes", () => {
        const menu = open();
        entityManager.destroyEntity(target);
        frame();
        frame();
        expect(entityManager.exists(menu)).toBe(false);
    });

    test("a menu copies its owner's root scale, so its point is in the owner's units", () => {
        const scaledOwner = entityManager.createEntity("scaledOwner", [Object.assign(new UiText(), {text: "x"}), new UiInteractable(), Object.assign(new UiScale(), {scale: DOUBLE_SCALE})]);
        world.step(SHORT_MS);
        const menu = openUiContextMenu(world, scaledOwner, ITEMS, MENU_X, MENU_Y);
        frame();
        frame();
        const rect = component(entityManager, menu, UiRect);
        expect([component(entityManager, menu, UiScale).scale, rect.x, rect.y]).toEqual([DOUBLE_SCALE, MENU_X, MENU_Y]);
    });

    test("a right click on the owner asks for a context menu that the app opens at the pointer", () => {
        const [x, y] = centreOf(target);
        frame(moveTo(x, y), pointer("pointerDown", x, y, PointerButton.Right), pointer("pointerUp", x, y, PointerButton.Right));
        const request = contextMenuOn(world.resources.get(UiEvents), target);
        expect(request === undefined).toBe(false);
        const menu = openUiContextMenu(world, target, ITEMS, request!.x, request!.y);
        frame();
        frame();
        const rect = component(entityManager, menu, UiRect);
        expect([rect.x, rect.y, focused()]).toEqual([x, y, nameOf(menu)]);
        expect(frame(pointer("pointerDown", EMPTY_X, EMPTY_Y), pointer("pointerUp", EMPTY_X, EMPTY_Y))).toEqual([`cancel ${nameOf(menu)}`]);
    });

    test("an empty item list opens nothing", () => {
        expect(openUiContextMenu(world, target, [], MENU_X, MENU_Y)).toBe(NULL_ENTITY);
        frame();
        expect(openMenus()).toEqual([]);
    });
});
