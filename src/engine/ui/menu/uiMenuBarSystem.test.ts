import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {centreOf, componentOf, pointerAt, tapKey} from "../../testing/uiTestRig";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiMenu} from "./uiMenu";
import {UiMenuBar} from "./uiMenuBar";
import type {UiMenuBarMenu} from "./uiMenuBar";
import {UiMenuBarState} from "./uiMenuBarState";
import {menuItem, submenuItem, UI_MENU_SEPARATOR} from "./uiMenuItem";
import {openUiContextMenu} from "./uiMenuPopup";
import {UiMenuRow} from "./uiMenuRow";
import {UiMenuState} from "./uiMenuState";
import {UI_MENU_SYSTEMS} from "./uiMenuSystems";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupDismissSystem";
import {UiMenuTheme} from "./uiMenuTheme";
import {UiRect} from "../node/uiRect";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiText} from "../node/uiText";
import {UI_TOOLTIP_SYSTEMS} from "../popup/uiTooltipSystem";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const SHORT_MS = 16;
const TITLE_PADDING_Y = 0.25;
const TEXT_ROW = 1;
const PADDED_SIDES = 2;
const FILE = 0, EDIT = 1, VIEW = 2;
const ALT: Modifiers = {...NO_MODIFIERS, alt: true};

const MENUS: readonly UiMenuBarMenu[] = [
    {label: "File", items: [menuItem("file.new", "New"), UI_MENU_SEPARATOR, submenuItem("file.recent", "Recent", [menuItem("file.recent.a", "a.json")])]},
    {label: "Edit", items: [menuItem("edit.undo", "Undo"), menuItem("edit.redo", "Redo")]},
    {label: "View", items: [menuItem("view.zoom", "Zoom")]},
];

describe("UiMenuBarSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let bar: Entity;
    let editor: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step(SHORT_MS);
        return world.resources.get(UiEvents).of("choose").map(event => `choose ${entityManager.nameOf(event.target)} ${event.id}`);
    }

    function settle(...events: readonly InputEvent[]): string[] {
        const chosen = frame(...events);
        frame();
        return chosen;
    }

    function stateOf(): UiMenuBarState {
        return componentOf(entityManager, bar, UiMenuBarState);
    }

    function title(index: number): Entity {
        return stateOf().titles[index];
    }

    function openMenu(): Entity {
        return stateOf().menu;
    }

    function openLabel(): string {
        const menu = openMenu();
        if (menu === NULL_ENTITY || !entityManager.exists(menu)) return "none";
        return componentOf(entityManager, menu, UiMenu).items[0].label;
    }

    function highlighted(): number {
        return componentOf(entityManager, openMenu(), UiMenuState).highlighted;
    }

    function focused(): string {
        const focusedEntity = world.resources.get(UiFocus).focused;
        if (focusedEntity === NULL_ENTITY) return "none";
        const entity = entityManager.getComponent<UiMenuRow>(focusedEntity, UiMenuRow)?.menu ?? focusedEntity;
        if (entityManager.getComponent<UiMenu>(entity, UiMenu) !== undefined) return `menu ${componentOf(entityManager, entity, UiMenu).items[0].label}`;
        return entityManager.getComponent<UiText>(entity, UiText)?.text ?? entityManager.nameOf(entity) ?? String(entity);
    }

    function click(entity: Entity): string[] {
        const [x, y] = centreOf(entityManager, entity);
        return settle(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y), pointerAt("pointerUp", x, y));
    }

    function hover(entity: Entity): void {
        const [x, y] = centreOf(entityManager, entity);
        settle(pointerAt("pointerMove", x, y));
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_MENU_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = componentOf(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        bar = entityManager.createEntity("bar", [Object.assign(new UiMenuBar(), {menus: MENUS}), Object.assign(new UiLayout(), {direction: "row"})]);
        editor = entityManager.createEntity("editor", [Object.assign(new UiText(), {text: "editor"}), new UiInteractable(), new UiFocusable()]);
        const root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start"})]);
        entityManager.addComponent(root, new Children(bar, editor));
        entityManager.addComponent(bar, new Parent(root));
        entityManager.addComponent(editor, new Parent(root));
        settle();
        world.resources.getOrCreate(UiFocus).focus(editor);
        settle();
    });

    test("the theme's title padding pads every title above and below its label, also for a theme that arrives after the titles", () => {
        world.resources.insert(Object.assign(new UiMenuTheme(), {titlePaddingY: TITLE_PADDING_Y}));
        settle();
        expect(stateOf().titles.map(entity => componentOf(entityManager, entity, UiRect).height)).toEqual(MENUS.map(() => TEXT_ROW + PADDED_SIDES * TITLE_PADDING_Y));
    });

    test("the bar keeps one focusable title per menu, outside the tab order, relabels in place and rebuilds when the count changes", () => {
        const titles = [...stateOf().titles];
        expect(titles.map(entity => componentOf(entityManager, entity, UiText).text)).toEqual(["File", "Edit", "View"]);
        expect(titles.map(entity => componentOf(entityManager, entity, UiRect).x)).toEqual([0, 6, 12]);
        expect(titles.map(entity => componentOf(entityManager, entity, UiFocusable).tabIndex < 0)).toEqual([true, true, true]);
        settle(...tapKey(Key.Tab));
        expect(focused()).toBe("editor");
        componentOf(entityManager, bar, UiMenuBar).menus = [{...MENUS[FILE], label: "Files"}, MENUS[EDIT], MENUS[VIEW]];
        settle();
        expect([stateOf().titles, componentOf(entityManager, titles[FILE], UiText).text]).toEqual([titles, "Files"]);
        componentOf(entityManager, bar, UiMenuBar).menus = [MENUS[EDIT]];
        settle();
        expect([stateOf().titles.length, titles.some(entity => entityManager.exists(entity)), componentOf(entityManager, title(0), UiText).text]).toEqual([1, false, "Edit"]);
    });

    test("a click opens the title's menu below it with nothing highlighted, a second click closes it and focus goes back", () => {
        click(title(EDIT));
        const titleRect = componentOf(entityManager, title(EDIT), UiRect), menuRect = componentOf(entityManager, openMenu(), UiRect);
        expect([openLabel(), menuRect.x, menuRect.y, highlighted(), focused()]).toEqual(["Undo", titleRect.x, titleRect.y + titleRect.height, NO_ROW_INDEX, "menu Undo"]);
        click(title(EDIT));
        expect([openLabel(), stateOf().open, focused()]).toEqual(["none", NO_ROW_INDEX, "editor"]);
    });

    test("while a menu is open hovering another title switches to its menu; with none open hovering opens nothing", () => {
        hover(title(VIEW));
        expect(openLabel()).toBe("none");
        click(title(FILE));
        const file = openMenu();
        hover(title(VIEW));
        expect([openLabel(), entityManager.exists(file), stateOf().open, focused()]).toEqual(["Zoom", false, VIEW, "menu Zoom"]);
    });

    test("F10 focuses the first title without opening, Left and Right wrap, Down opens with the first item highlighted, Esc steps back out", () => {
        settle(...tapKey(Key.F10));
        expect([focused(), openLabel()]).toEqual(["File", "none"]);
        settle(...tapKey(Key.Left));
        expect(focused()).toBe("View");
        settle(...tapKey(Key.Right));
        settle(...tapKey(Key.Right));
        expect(focused()).toBe("Edit");
        settle(...tapKey(Key.Down));
        expect([openLabel(), highlighted(), focused()]).toEqual(["Undo", 0, "menu Undo"]);
        settle(...tapKey(Key.Escape));
        expect([openLabel(), focused()]).toEqual(["none", "Edit"]);
        settle(...tapKey(Key.Escape));
        expect(focused()).toBe("editor");
    });

    test("Right on a leaf switches to the next menu and Left on the top level to the previous; Right on a submenu item opens it instead", () => {
        settle(...tapKey(Key.F10));
        settle(...tapKey(Key.Enter));
        settle(...tapKey(Key.Right));
        expect([openLabel(), highlighted(), focused()]).toEqual(["Undo", 0, "menu Undo"]);
        settle(...tapKey(Key.Left));
        settle(...tapKey(Key.Left));
        expect([openLabel(), focused()]).toEqual(["Zoom", "menu Zoom"]);
        settle(...tapKey(Key.Right));
        expect(openLabel()).toBe("New");
        settle(...tapKey(Key.End));
        settle(...tapKey(Key.Right));
        const recent = componentOf(entityManager, openMenu(), UiMenuState).submenu;
        expect([openLabel(), entityManager.exists(recent), focused()]).toEqual(["New", true, "menu a.json"]);
        settle(...tapKey(Key.Left));
        expect([entityManager.exists(recent), focused()]).toEqual([false, "menu New"]);
    });

    test("choosing emits choose on the bar and returns focus to where it was before the bar took it", () => {
        settle(...tapKey(Key.F10));
        settle(...tapKey(Key.Right));
        settle(...tapKey(Key.Down));
        settle(...tapKey(Key.Down));
        expect(settle(...tapKey(Key.Enter))).toEqual(["choose bar edit.redo"]);
        expect([openLabel(), focused()]).toEqual(["none", "editor"]);
        click(title(VIEW));
        expect(click(componentOf(entityManager, openMenu(), UiMenuState).rows[0])).toEqual(["choose bar view.zoom"]);
        expect(focused()).toBe("editor");
    });

    test("an Alt tap focuses the first title and another leaves the bar; Alt held across another key does not", () => {
        settle({type: "keyDown", key: Key.Alt, repeat: false, ...ALT});
        settle({type: "keyUp", key: Key.Alt, ...NO_MODIFIERS});
        expect(focused()).toBe("File");
        settle({type: "keyDown", key: Key.Alt, repeat: false, ...ALT}, {type: "keyUp", key: Key.Alt, ...NO_MODIFIERS});
        expect(focused()).toBe("editor");
        settle({type: "keyDown", key: Key.Alt, repeat: false, ...ALT}, ...tapKey(Key.D, ALT), {type: "keyUp", key: Key.Alt, ...NO_MODIFIERS});
        expect(focused()).toBe("editor");
    });

    test("F10 while a context menu has focus closes it and moves to the bar, and leaving the bar returns to the menu's owner", () => {
        const contextMenu = openUiContextMenu(world, editor, [menuItem("copy", "Copy")], 0, 1);
        settle();
        expect(focused()).toBe("menu Copy");
        settle(...tapKey(Key.F10));
        expect([entityManager.exists(contextMenu), focused()]).toEqual([false, "File"]);
        settle(...tapKey(Key.Escape));
        expect(focused()).toBe("editor");
    });

    test("new items for the open bar menu update it in place: a Redo enabled while the menu is open can be chosen at once", () => {
        const withRedo = (disabled: boolean): UiMenuBarMenu[] => [MENUS[FILE], {label: "Edit", items: [menuItem("edit.undo", "Undo"), menuItem("edit.redo", "Redo", {disabled})]}, MENUS[VIEW]];
        componentOf(entityManager, bar, UiMenuBar).menus = withRedo(true);
        settle();
        settle(...tapKey(Key.F10));
        settle(...tapKey(Key.Right));
        settle(...tapKey(Key.Down));
        settle(...tapKey(Key.Down));
        const editMenu = openMenu();
        expect([highlighted(), settle(...tapKey(Key.Enter))]).toEqual([1, []]);
        componentOf(entityManager, bar, UiMenuBar).menus = withRedo(false);
        settle();
        expect([openMenu(), highlighted(), focused()]).toEqual([editMenu, 1, "menu Undo"]);
        expect(settle(...tapKey(Key.Enter))).toEqual(["choose bar edit.redo"]);
    });

    test("the open bar menu closes when its entry disappears from the bar", () => {
        click(title(VIEW));
        const view = openMenu();
        componentOf(entityManager, bar, UiMenuBar).menus = [MENUS[FILE], MENUS[EDIT]];
        settle();
        expect([entityManager.exists(view), stateOf().open, stateOf().titles.length]).toEqual([false, NO_ROW_INDEX, 2]);
    });

    test("F10 inside an open bar menu closes it and returns focus", () => {
        click(title(FILE));
        settle(...tapKey(Key.F10));
        expect([openLabel(), focused()]).toEqual(["none", "editor"]);
    });
});
