import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, EntityQuery, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiEvents} from "../input/uiEvents";
import {KEYBOARD_FOCUS, POINTER_FOCUS, UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiModal} from "./uiModal";
import {UiOffset} from "../node/uiOffset";
import {UI_MODAL_SYSTEMS} from "./uiModalSystems";
import {UI_POPUP_SORT_ORDER, UiPopup} from "./uiPopup";
import {UI_POPUP_MENU_SYSTEMS} from "./uiPopupMenuSystems";
import {UI_POPUP_SYSTEMS} from "./uiPopupSystems";
import {UiRect} from "../node/uiRect";
import {UiSize} from "../node/uiSize";
import {UiSortOrder} from "../node/uiSortOrder";
import {UiText} from "../node/uiText";
import {UiTreeIndex} from "../node/uiTreeIndex";
import {UiTooltip} from "./uiTooltip";
import {TOOLTIP_GRACE_MS} from "./uiTooltipSystem";
import {UI_TOOLTIP_SYSTEMS} from "./uiTooltipSystems";
import {builtInUiTooltipTheme, UiTooltipTheme} from "./uiTooltipTheme";
import {MS_PER_SECOND} from "../../math/units";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const BUTTON_WIDTH = 6;
const EMPTY_X = 35;
const EMPTY_Y = 10;
const JUST_BEFORE_MS = 1;
const NO_TIME_MS = 0;
const LONG_WAIT_MS = 5000;
const OWN_DELAY_SECONDS = 0.1;
const HELP_TEXT = "Opens help";
const ROW_TEXT = "The whole row";
const LONG_TEXT = "A tooltip long enough that it has to wrap onto more than one line of text";
const SIDE_PADDING_COLUMNS = 2;

interface ShownTooltip {
    readonly text: string;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
}

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function attach(entityManager: EntityManager, parent: Entity, children: readonly Entity[]): void {
    entityManager.addComponent(parent, new Children(...children));
    for (const child of children) entityManager.addComponent(child, new Parent(parent));
}

function fixedSize(width: number, height: number): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fixed", heightMode: "fixed", width, height});
}

function pointer(type: "pointerDown" | "pointerUp" | "pointerMove", x: number, y: number): InputEvent {
    if (type === "pointerMove") return {type, x, y, ...NO_MODIFIERS};
    return {type, button: PointerButton.Left, x, y, ...NO_MODIFIERS};
}

describe("UiTooltipSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let tooltips: EntityQuery<[typeof UiPopup, typeof UiText]>;
    let help: Entity;
    let other: Entity;
    let row: Entity;
    let rowButton: Entity;

    function button(name: string, tip: string | undefined, ...extra: Component[]): Entity {
        const components: Component[] = [new UiInteractable(), new UiFocusable(), fixedSize(BUTTON_WIDTH, 1), Object.assign(new UiText(), {text: name}), ...extra];
        if (tip !== undefined) components.push(Object.assign(new UiTooltip(), {text: tip}));
        return entityManager.createEntity(name, components);
    }

    function elapse(ms: number, ...events: readonly InputEvent[]): void {
        for (const event of events) input.enqueue(event);
        world.step(ms);
    }

    function centreOf(entity: Entity): [number, number] {
        const rect = component(entityManager, entity, UiRect);
        return [rect.x + rect.width / 2, rect.y + rect.height / 2];
    }

    function hover(entity: Entity): void {
        const [x, y] = centreOf(entity);
        elapse(NO_TIME_MS, pointer("pointerMove", x, y));
    }

    function shown(): ShownTooltip[] {
        const found: ShownTooltip[] = [];
        tooltips.stream({read: {popup: UiPopup, text: UiText, rect: UiRect}}).forEach(({text, rect}) => {
            found.push({text: text.text, x: rect.x, y: rect.y, width: rect.width, height: rect.height});
        });
        return found;
    }

    function shownTexts(): string[] {
        return shown().map(tooltip => tooltip.text);
    }

    function waitOut(delayMs: number): void {
        elapse(delayMs);
        elapse(NO_TIME_MS);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_MODAL_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        tooltips = new EntityQuery(world, [UiPopup, UiText]);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        Object.assign(component(entityManager, camera, ScreenSize), {x: SCREEN_WIDTH, y: SCREEN_HEIGHT});
        help = button("help", HELP_TEXT);
        other = button("other", undefined);
        rowButton = button("rowButton", undefined);
        row = entityManager.createEntity("row", [new UiLayout(), Object.assign(new UiTooltip(), {text: ROW_TEXT}), new UiBox()]);
        attach(entityManager, row, [rowButton]);
        const page = entityManager.createEntity("page", [Object.assign(new UiLayout(), {align: "start"})]);
        attach(entityManager, page, [help, other, row]);
        world.step();
    });

    test("hovering a node for the theme's delay shows its text below it, and leaving hides it", () => {
        const delayMs = builtInUiTooltipTheme().delaySeconds * MS_PER_SECOND;
        hover(help);
        elapse(delayMs - JUST_BEFORE_MS);
        elapse(NO_TIME_MS);
        expect(shown()).toEqual([]);
        waitOut(JUST_BEFORE_MS);
        const anchor = component(entityManager, help, UiRect);
        expect(shown()).toEqual([{text: HELP_TEXT, x: anchor.x, y: anchor.y + anchor.height, width: HELP_TEXT.length + SIDE_PADDING_COLUMNS, height: 1}]);
        elapse(NO_TIME_MS, pointer("pointerMove", EMPTY_X, EMPTY_Y));
        elapse(NO_TIME_MS);
        expect(shown()).toEqual([]);
    });

    test("moving to another tooltip node within the grace window after one showed shows it at once; after the window, or after a press, the delay applies again", () => {
        hover(help);
        waitOut(LONG_WAIT_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        hover(rowButton);
        elapse(NO_TIME_MS);
        expect(shownTexts()).toEqual([ROW_TEXT]);
        elapse(NO_TIME_MS, pointer("pointerMove", EMPTY_X, EMPTY_Y));
        elapse(TOOLTIP_GRACE_MS - JUST_BEFORE_MS);
        hover(help);
        elapse(NO_TIME_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        elapse(NO_TIME_MS, pointer("pointerMove", EMPTY_X, EMPTY_Y));
        elapse(TOOLTIP_GRACE_MS + JUST_BEFORE_MS);
        hover(rowButton);
        elapse(NO_TIME_MS);
        expect(shownTexts()).toEqual([]);
        hover(help);
        waitOut(LONG_WAIT_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        const [x, y] = centreOf(help);
        elapse(NO_TIME_MS, pointer("pointerDown", x, y), pointer("pointerUp", x, y));
        hover(rowButton);
        elapse(NO_TIME_MS);
        expect(shownTexts()).toEqual([]);
    });

    test("a node's own delay beats the theme's, and the tooltip draws in the theme's colours", () => {
        component(entityManager, help, UiTooltip).delaySeconds = OWN_DELAY_SECONDS;
        hover(help);
        waitOut(OWN_DELAY_SECONDS * MS_PER_SECOND);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        const style = builtInUiTooltipTheme();
        let colours: unknown[] = [];
        tooltips.stream({read: {popup: UiPopup, text: UiText, box: UiBox}}).forEach(({text, box}) => {
            colours = [box.background, text.foreground, box.border];
        });
        expect(colours).toEqual([style.background, style.foreground, style.border]);
    });

    test("a theme edit while the tooltip shows restyles it on the next frame", () => {
        hover(help);
        waitOut(LONG_WAIT_MS);
        const theme = world.resources.insert(new UiTooltipTheme());
        Object.assign(theme, {background: TextColor.BLUE, foreground: TextColor.WHITE, border: "single", paddingX: 0});
        elapse(NO_TIME_MS);
        let look: unknown[] = [];
        tooltips.stream({read: {popup: UiPopup, text: UiText, box: UiBox, layout: UiLayout}}).forEach(({text, box, layout}) => {
            look = [text.text, box.background, text.foreground, box.border, layout.paddingLeft];
        });
        expect(look).toEqual([HELP_TEXT, TextColor.BLUE, TextColor.WHITE, "single", 0]);
    });

    test("a focus tooltip whose node moves wholly out of view hides and stays hidden", () => {
        world.resources.get(UiFocus).focus(help, KEYBOARD_FOCUS);
        elapse(NO_TIME_MS);
        waitOut(LONG_WAIT_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        const page = entityManager.getComponent<Parent>(help, Parent)!.entity;
        entityManager.addComponent(page, Object.assign(new UiOffset(), {y: SCREEN_HEIGHT + 1}));
        elapse(NO_TIME_MS);
        elapse(NO_TIME_MS);
        const opened: number[] = [];
        for (let frame = 0; frame < 4; frame++) {
            elapse(LONG_WAIT_MS);
            opened.push(shown().length);
        }
        expect(opened).toEqual([0, 0, 0, 0]);
    });

    test("a press anywhere or a key press hides it, and it stays hidden until the pointer reaches another node", () => {
        hover(help);
        waitOut(LONG_WAIT_MS);
        elapse(NO_TIME_MS, pointer("pointerDown", EMPTY_X, EMPTY_Y), pointer("pointerUp", EMPTY_X, EMPTY_Y));
        waitOut(LONG_WAIT_MS);
        expect(shown()).toEqual([]);
        hover(other);
        hover(help);
        waitOut(LONG_WAIT_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        elapse(NO_TIME_MS, {type: "keyDown", key: Key.A, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key: Key.A, ...NO_MODIFIERS});
        waitOut(LONG_WAIT_MS);
        expect(shown()).toEqual([]);
    });

    test("keyboard focus on the node or inside it shows its tooltip after the delay, losing focus hides it, and pointer focus shows nothing", () => {
        const focus = world.resources.get(UiFocus);
        focus.focus(rowButton, KEYBOARD_FOCUS);
        elapse(NO_TIME_MS);
        waitOut(LONG_WAIT_MS);
        const anchor = component(entityManager, row, UiRect);
        expect(shown().map(tooltip => [tooltip.text, tooltip.y])).toEqual([[ROW_TEXT, anchor.y + anchor.height]]);
        focus.blur();
        elapse(NO_TIME_MS);
        elapse(NO_TIME_MS);
        expect(shown()).toEqual([]);
        focus.focus(help, POINTER_FOCUS);
        elapse(NO_TIME_MS);
        waitOut(LONG_WAIT_MS);
        expect(shown()).toEqual([]);
    });

    test("the deepest hovered node with a tooltip wins over the row around it", () => {
        component(entityManager, rowButton, UiInteractable).click = true;
        entityManager.addComponent(rowButton, Object.assign(new UiTooltip(), {text: HELP_TEXT}));
        world.step();
        hover(rowButton);
        waitOut(LONG_WAIT_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
    });

    test("changing the text while shown updates it, and emptying it, disabling or destroying the node hides it", () => {
        hover(help);
        waitOut(LONG_WAIT_MS);
        component(entityManager, help, UiTooltip).text = ROW_TEXT;
        elapse(NO_TIME_MS);
        expect(shownTexts()).toEqual([ROW_TEXT]);
        component(entityManager, help, UiTooltip).text = "";
        elapse(NO_TIME_MS);
        elapse(NO_TIME_MS);
        expect(shown()).toEqual([]);
        component(entityManager, help, UiTooltip).text = HELP_TEXT;
        hover(other);
        hover(help);
        waitOut(LONG_WAIT_MS);
        entityManager.setEnabledState(help, false);
        elapse(NO_TIME_MS);
        elapse(NO_TIME_MS);
        expect(shown()).toEqual([]);
        entityManager.setEnabledState(help, true);
        world.step();
        hover(other);
        hover(help);
        waitOut(LONG_WAIT_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        entityManager.destroyEntity(help);
        elapse(NO_TIME_MS);
        elapse(NO_TIME_MS);
        expect(shown()).toEqual([]);
    });

    test("the tooltip never takes pointer hits or focus: a press where it draws reaches the control under it", () => {
        const focus = world.resources.get(UiFocus);
        focus.focus(rowButton, POINTER_FOCUS);
        hover(help);
        waitOut(LONG_WAIT_MS);
        const [tip] = shown();
        const [, otherY] = centreOf(other);
        expect(otherY >= tip.y && otherY < tip.y + tip.height).toBe(true);
        const x = tip.x + 1;
        elapse(NO_TIME_MS, pointer("pointerMove", x, otherY), pointer("pointerDown", x, otherY));
        elapse(NO_TIME_MS, pointer("pointerUp", x, otherY));
        const clicks = world.resources.get(UiEvents).of("click").map(click => entityManager.nameOf(click.target));
        expect([clicks, focus.focused === other]).toEqual([["other"], true]);
    });

    test("an open popup stays open while a tooltip shows and hides", () => {
        const popup = entityManager.createEntity("menu", [Object.assign(new UiPopup(), {anchor: other}), fixedSize(BUTTON_WIDTH, 1)]);
        world.step();
        hover(help);
        waitOut(LONG_WAIT_MS);
        hover(other);
        elapse(NO_TIME_MS);
        expect([entityManager.exists(popup), shown()]).toEqual([true, []]);
    });

    test("with the menu popup systems a tooltip on an item in a submenu sorts above the submenu", () => {
        createSystems(world, UI_POPUP_MENU_SYSTEMS);
        const menu = entityManager.createEntity("menu", [Object.assign(new UiPopup(), {anchor: other}), fixedSize(BUTTON_WIDTH, 1)]);
        world.step();
        const tipped = button("tipped", HELP_TEXT);
        const submenu = entityManager.createEntity("submenu", [Object.assign(new UiPopup(), {anchor: other, placement: "rightOf", parentPopup: menu}), new UiLayout()]);
        attach(entityManager, submenu, [tipped]);
        world.step();
        hover(tipped);
        waitOut(LONG_WAIT_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        const tree = world.resources.get(UiTreeIndex);
        const topmost = tree.entities[tree.roots[tree.roots.length - 1]];
        const orders = [submenu, topmost].map(entity => component(entityManager, entity, UiSortOrder).order);
        expect([entityManager.getComponent<UiText>(topmost, UiText)?.text, orders]).toEqual([HELP_TEXT, [UI_POPUP_SORT_ORDER + 1, UI_POPUP_SORT_ORDER + 2]]);
    });

    test("a modal opening above the hovered node hides its tooltip", () => {
        hover(help);
        waitOut(LONG_WAIT_MS);
        expect(shownTexts()).toEqual([HELP_TEXT]);
        entityManager.createEntity("modal", [new UiModal()]);
        elapse(NO_TIME_MS);
        elapse(NO_TIME_MS);
        expect(shown()).toEqual([]);
    });

    test("long text wraps at the theme's max width", () => {
        component(entityManager, help, UiTooltip).text = LONG_TEXT;
        hover(help);
        waitOut(LONG_WAIT_MS);
        const [tip] = shown();
        expect([tip.width, tip.height > 1]).toEqual([builtInUiTooltipTheme().maxWidth, true]);
    });

    test("leaving the node before the delay shows nothing", () => {
        hover(help);
        elapse(LONG_WAIT_MS / 2, pointer("pointerMove", EMPTY_X, EMPTY_Y));
        waitOut(LONG_WAIT_MS);
        expect([shown(), world.resources.get(UiFocus).focused]).toEqual([[], NULL_ENTITY]);
    });
});
