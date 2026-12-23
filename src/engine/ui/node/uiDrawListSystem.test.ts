import {beforeEach, describe, expect, test} from "../../testing/harness";
import {attachChildren, componentOf, createUiTestWorld, drawnCommandsOf, fixedSize, fixedWidth, labelled, pointerAt, scaled, sortedAt, spawnRoot} from "../../testing/uiTestRig";
import type {DrawnCommand} from "../../testing/uiTestRig";
import {createSystems} from "../../core";
import type {Entity, EntityManager, World} from "../../core";
import {Input} from "../../input/input";
import {TextColor} from "../../rendering/textColor";
import {setSceneRootOrder} from "../../scene/sceneHierarchy";
import type {UiTextAlign, UiTextOverflow} from "../layout/flexStyle";
import {UiBox} from "./uiBox";
import {UI_BORDER_SINGLE, UI_DRAW_BORDER, UI_DRAW_FILL, UI_DRAW_TEXT, UiDrawList} from "./uiDrawList";
import {UiDrawListSystem} from "./uiDrawListSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {ELLIPSIS_CODE_POINT} from "./uiTextDraw";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "./uiLayout";
import {REQUESTED_UI_SCALE_RULE, UiScaleSnapping} from "./uiScaleSnapping";
import {UiScroll} from "./uiScroll";
import {UiText} from "./uiText";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const PANEL_WIDTH = 12;
const PANEL_HEIGHT = 4;
const DOUBLE_SCALE = 2;
const SQUARE_CORNERS = 0;
const ROUNDED_CORNERS = 1.5;
const LEADING_COLUMNS = 3;
const TRAILING_COLUMNS = 2;

const BLUE_FRAME: Partial<UiBox> = {background: TextColor.BLUE, border: "single", borderColor: TextColor.WHITE};

function uiText(value: string, options: Partial<UiText> = {}): UiText {
    return Object.assign(labelled(value), options);
}

describe("UiDrawListSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let root: Entity;

    function drawn(): DrawnCommand[] {
        world.step();
        return drawnCommandsOf(world.resources.get(UiDrawList));
    }

    function texts(): DrawnCommand[] {
        return drawn().filter(command => command.kind === UI_DRAW_TEXT);
    }

    function panelWith(children: readonly Entity[], box: Partial<UiBox> = {}): Entity {
        const panel = entityManager.createEntity("panel", [Object.assign(new UiLayout(), {align: "start"}), Object.assign(new UiBox(), box), fixedWidth(PANEL_WIDTH)]);
        attachChildren(entityManager, panel, children);
        attachChildren(entityManager, root, [panel]);
        return panel;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
        root = spawnRoot(entityManager, []);
    });

    test("a box emits its fill then its border, then its children's text inside the border, in tree order", () => {
        panelWith([
            entityManager.createEntity("title", [uiText("Title", {foreground: TextColor.YELLOW})]),
            entityManager.createEntity("body", [uiText("Body")]),
        ], BLUE_FRAME);
        const commands = drawn();
        expect(commands.map(command => command.kind)).toEqual([UI_DRAW_FILL, UI_DRAW_BORDER, UI_DRAW_TEXT, UI_DRAW_TEXT]);
        const [fill, border, title, body] = commands;
        expect([fill, border].map(({x, y, width, height, color}) => [x, y, width, height, color])).toEqual([[0, 0, PANEL_WIDTH, PANEL_HEIGHT, TextColor.BLUE], [0, 0, PANEL_WIDTH, PANEL_HEIGHT, TextColor.WHITE]]);
        expect(world.resources.get(UiDrawList).borders[1]).toBe(UI_BORDER_SINGLE);
        expect([title.x, title.y, title.width, title.height, title.color, title.text]).toEqual([1, 1, 5, 1, TextColor.YELLOW, "Title"]);
        expect([body.x, body.y, body.width, body.text]).toEqual([1, 2, 4, "Body"]);
    });

    test("a box's corner radius rides on its fill and border, and a text background stays square", () => {
        panelWith([entityManager.createEntity("label", [uiText("x", {background: TextColor.RED})])], {...BLUE_FRAME, cornerRadius: ROUNDED_CORNERS});
        world.step();
        const list = world.resources.get(UiDrawList);
        expect(Array.from(list.kinds.subarray(0, list.count))).toEqual([UI_DRAW_FILL, UI_DRAW_BORDER, UI_DRAW_FILL, UI_DRAW_TEXT]);
        expect(Array.from(list.cornerRadii.subarray(0, list.count))).toEqual([ROUNDED_CORNERS, ROUNDED_CORNERS, SQUARE_CORNERS, SQUARE_CORNERS]);
    });

    test("alignX places each line at the start, centre or end of the content box", () => {
        const stretched = (value: string, alignX: UiTextAlign) => entityManager.createEntity(value, [uiText(value, {alignX}), fixedWidth(10)]);
        panelWith([stretched("ab", "start"), stretched("cd", "center"), stretched("ef", "end")]);
        expect(texts().map(command => [command.text, command.x])).toEqual([["ab", 0], ["cd", 4], ["ef", 8]]);
    });

    test("a text background is a one-row fill of exactly each drawn run, emitted just before it in the same clip", () => {
        const run = (value: string, alignX: UiTextAlign, overflow: UiTextOverflow = "clip") =>
            entityManager.createEntity(value, [uiText(value, {alignX, overflow, background: TextColor.RED}), fixedWidth(6)]);
        panelWith([run("ab", "start"), run("cd", "center"), run("ef", "end"), run("abcdefgh", "start", "ellipsis")]);
        const commands = drawn();
        expect(commands.map(command => command.kind)).toEqual([UI_DRAW_FILL, UI_DRAW_TEXT, UI_DRAW_FILL, UI_DRAW_TEXT, UI_DRAW_FILL, UI_DRAW_TEXT, UI_DRAW_FILL, UI_DRAW_TEXT]);
        const texts = commands.filter(command => command.kind === UI_DRAW_TEXT);
        expect(texts.map(command => [command.x, command.width])).toEqual([[0, 2], [2, 2], [4, 2], [0, 6]]);
        for (let i = 0; i < commands.length; i += 2) {
            const fill = commands[i], text = commands[i + 1];
            expect([fill.x, fill.y, fill.width, fill.height, fill.color, fill.clip]).toEqual([text.x, text.y, text.width, 1, TextColor.RED, text.clip]);
        }
    });

    test("a word-wrapped text with a background fills each line's run, and the default background emits no fill", () => {
        panelWith([
            entityManager.createEntity("wrapped", [uiText("one two three", {wrap: "word", background: TextColor.BLUE}), fixedWidth(9)]),
            entityManager.createEntity("plain", [uiText("plain")]),
        ]);
        const commands = drawn();
        expect(commands.map(command => command.kind)).toEqual([UI_DRAW_FILL, UI_DRAW_TEXT, UI_DRAW_FILL, UI_DRAW_TEXT, UI_DRAW_TEXT]);
        expect(commands.filter(command => command.kind === UI_DRAW_FILL).map(fill => [fill.x, fill.y, fill.width])).toEqual([[0, 0, 7], [0, 1, 5]]);
    });

    test("a text's leading and trailing adornment columns move it right and narrow where it aligns, wraps and clips", () => {
        const adorned = (value: string, options: Partial<UiText>, width: number) =>
            entityManager.createEntity(value, [uiText(value, {...options, leadingColumns: LEADING_COLUMNS, trailingColumns: TRAILING_COLUMNS}), fixedWidth(width)]);
        const width = LEADING_COLUMNS + 6 + TRAILING_COLUMNS;
        panelWith([
            adorned("ab", {}, width),
            adorned("cd", {alignX: "end"}, width),
            adorned("one two", {wrap: "word"}, LEADING_COLUMNS + 4 + TRAILING_COLUMNS),
            adorned("abcdefgh", {}, width),
        ]);
        expect(texts().map(command => [command.text, command.x, command.y])).toEqual([
            ["ab", LEADING_COLUMNS, 0],
            ["cd", LEADING_COLUMNS + 4, 1],
            ["one", LEADING_COLUMNS, 2],
            ["two", LEADING_COLUMNS, 3],
            ["abcdef", LEADING_COLUMNS, 4],
        ]);
    });

    test("a line wider than its box is cut at the content width, with an ellipsis in the last column when asked", () => {
        panelWith([
            entityManager.createEntity("clipped", [uiText("abcdefgh"), fixedWidth(5)]),
            entityManager.createEntity("ellipsis", [uiText("abcdefgh", {overflow: "ellipsis"}), fixedWidth(5), Object.assign(new UiLayout(), {paddingLeft: 1})]),
            entityManager.createEntity("fits", [uiText("abc", {overflow: "ellipsis"}), fixedWidth(5)]),
        ]);
        const [clipped, ellipsis, fits] = texts();
        expect([clipped.text, clipped.width]).toEqual(["abcde", 5]);
        expect([ellipsis.text, ellipsis.x, ellipsis.width]).toEqual(["abc" + String.fromCodePoint(ELLIPSIS_CODE_POINT), 1, 4]);
        expect(fits.text).toBe("abc");
    });

    test("text carries the intersection of its clip and its content box, boxes carry their ancestors' clip", () => {
        const clipper = entityManager.createEntity("clipper", [Object.assign(new UiLayout(), {clip: true, align: "start"}), fixedSize(6, 3), Object.assign(new UiBox(), BLUE_FRAME)]);
        attachChildren(entityManager, clipper, [entityManager.createEntity("wide", [uiText("0123456789")])]);
        attachChildren(entityManager, root, [clipper]);
        const [fill, border, text] = drawn();
        expect(fill.clip).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
        expect(border.clip).toEqual([0, 0, SCREEN_WIDTH, SCREEN_HEIGHT]);
        expect([text.x, text.text]).toEqual([1, "0123456789"]);
        expect(text.clip).toEqual([1, 1, 5, 2]);
    });

    test("roots draw in sort order, each command naming its root, and each root records its effective scale", () => {
        entityManager.createEntity("front", [sortedAt(1), scaled(DOUBLE_SCALE), uiText("front")]);
        attachChildren(entityManager, root, [entityManager.createEntity("back", [uiText("back")])]);
        const commands = drawn(), list = world.resources.get(UiDrawList);
        expect(commands.map((command, index) => [command.text, list.scaleSlots[index]])).toEqual([["back", 0], ["front", 1]]);
        expect(list.slotScales).toEqual([1, DOUBLE_SCALE]);
    });

    test("roots draw in hierarchy order, then sort order comes first, and SceneRootOrder reorders the scene roots", () => {
        const first = entityManager.createEntity("first group"), second = entityManager.createEntity("second group");
        const late = entityManager.createEntity("late", [uiText("late")]), early = entityManager.createEntity("early", [uiText("early")]);
        attachChildren(entityManager, first, [early, late]);
        attachChildren(entityManager, second, [entityManager.createEntity("lone", [uiText("lone")])]);
        expect(texts().map(command => command.text)).toEqual(["early", "late", "lone"]);
        entityManager.addComponent(early, sortedAt(1));
        setSceneRootOrder(world, [second, root, first]);
        expect(texts().map(command => command.text)).toEqual(["lone", "late", "early"]);
    });

    test("the list keeps its version while nothing changes and rebuilds when a box or text does", () => {
        const label = entityManager.createEntity("label", [uiText("a")]);
        const panel = panelWith([label], BLUE_FRAME);
        world.step();
        const list = world.resources.get(UiDrawList);
        const built = list.version;
        world.step();
        world.step();
        expect(list.version).toBe(built);
        componentOf(entityManager, panel, UiBox).background = TextColor.GREEN;
        world.step();
        expect(list.version).toBe(built + 1);
        expect(drawnCommandsOf(list)[0].color).toBe(TextColor.GREEN);
        componentOf(entityManager, label, UiText).text = "b";
        world.step();
        expect(drawnCommandsOf(list).at(-1)!.text).toBe("b");
    });

    test("a box is drawn again in its hovered, pressed or disabled colours when its UiState changes", () => {
        createSystems(world, UI_INPUT_SYSTEMS);
        const panel = panelWith([], {...BLUE_FRAME, hoveredBackground: TextColor.GREEN, hoveredBorderColor: TextColor.YELLOW, pressedBackground: TextColor.RED});
        entityManager.addComponent(panel, new UiInteractable());
        const input = world.resources.getOrCreate(Input);
        const boxColors = (): number[] => drawn().slice(0, 2).map(command => command.color);
        expect(boxColors()).toEqual([TextColor.BLUE, TextColor.WHITE]);
        input.enqueue(pointerAt("pointerMove", 1, 1));
        expect(boxColors()).toEqual([TextColor.GREEN, TextColor.YELLOW]);
        input.enqueue(pointerAt("pointerDown", 1, 1));
        expect(boxColors()).toEqual([TextColor.RED, TextColor.YELLOW]);
        componentOf(entityManager, panel, UiInteractable).disabled = true;
        expect(boxColors()).toEqual([TextColor.BLUE, TextColor.WHITE]);
    });

    test("a new scale rule lays the roots out again at the scale it returns", () => {
        root = entityManager.createEntity("scaled", [uiText("x")]);
        world.step();
        world.resources.get(UiScaleSnapping).use({...REQUESTED_UI_SCALE_RULE, effectiveScale: () => DOUBLE_SCALE});
        world.step();
        expect(world.resources.get(UiDrawList).slotScales).toEqual([DOUBLE_SCALE, DOUBLE_SCALE]);
    });

    test("a scroll node's track and thumb are fills in its own clip, and its content is clipped short of the track", () => {
        const list = entityManager.createEntity("list", [new UiScroll(), fixedSize(PANEL_WIDTH, PANEL_HEIGHT)]);
        attachChildren(entityManager, list, Array.from({length: PANEL_HEIGHT * 2}, (_, i) => entityManager.createEntity(`row${i}`, [uiText(`item ${i}`)])));
        attachChildren(entityManager, root, [list]);
        const commands = drawn();
        const fills = commands.filter(command => command.kind === UI_DRAW_FILL);
        const screenClip = [0, 0, SCREEN_WIDTH, SCREEN_HEIGHT];
        const barX = PANEL_WIDTH - 1;
        expect(fills.map(fill => [fill.x, fill.y, fill.width, fill.height, fill.color, fill.clip])).toEqual([
            [barX, 0, 1, PANEL_HEIGHT, TextColor.BRIGHT_BLACK, screenClip],
            [barX, 0, 1, 2, TextColor.WHITE, screenClip],
        ]);
        expect(commands.indexOf(fills[1])).toBe(1);
        expect(commands.filter(command => command.kind === UI_DRAW_TEXT).every(command => command.clip[2] === barX)).toBe(true);
        componentOf(entityManager, list, UiScroll).scrollY = PANEL_HEIGHT;
        const scrolledThumb = drawn().filter(command => command.kind === UI_DRAW_FILL)[1];
        expect([scrolledThumb.y, scrolledThumb.height]).toEqual([PANEL_HEIGHT - 2, 2]);
    });
});
