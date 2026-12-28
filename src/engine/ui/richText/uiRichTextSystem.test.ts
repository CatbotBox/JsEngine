import {beforeEach, describe, expect, test} from "../../testing/harness";
import {entitiesByName, entityCounts, reloadedUiWorld} from "../../testing/reloadedUiWorld";
import {attachChildren, clickAt, componentOf, createUiTestWorld, drawnCommandsOf, fixedSize, fixedWidth, pointerAt, rectOf, scaled, spawnRoot, stepWith, tapKey} from "../../testing/uiTestRig";
import {EntityQuery} from "../../core";
import type {Component, Entity, EntityManager, World} from "../../core";
import {FAKE_TEXT_METRICS} from "../../testing/fakeTextMetrics";
import {Key} from "../../input/key";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UI_DRAW_FILL, UI_DRAW_FONT_TEXT, UI_DRAW_TEXT, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiLayout} from "../node/uiLayout";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiRect} from "../node/uiRect";
import {UiScroll} from "../node/uiScroll";
import {UI_SCROLL_LAYOUT_SYSTEMS} from "../node/uiScrollLayoutSystem";
import {UiText} from "../node/uiText";
import {UiRichText} from "./uiRichText";
import {UI_RICH_TEXT_SYSTEMS} from "./uiRichTextClickSystem";
import {UiRichTextLink} from "./uiRichTextLink";
import type {UiRichTextSpan} from "./uiRichTextSpan";
import {UiRichTextState} from "./uiRichTextState";
import {builtInUiRichTextTheme} from "./uiRichTextTheme";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const PARAGRAPH_WIDTH = 12;
const VIEW_HEIGHT = 4;
const PARAGRAPHS = 20;
const TWICE = 2;
const SYSTEMS = [UiDrawListSystem, ...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_RICH_TEXT_SYSTEMS];
const LINKED: readonly UiRichTextSpan[] = [{text: "see the "}, {text: "guide pages", link: "guide.md"}, {text: " now"}];

describe("UiRichText", () => {
    let world: World;
    let entityManager: EntityManager;

    function richText(spans: readonly UiRichTextSpan[], ...components: readonly Component[]): Entity {
        return entityManager.createEntity("text", [Object.assign(new UiRichText(), {spans}), ...components]);
    }

    function settle(): void {
        world.step();
        world.step();
    }

    function drawn(kind: number): [number, number, string, number][] {
        return drawnCommandsOf(world.resources.get(UiDrawList)).filter(command => command.kind === kind).map(({x, y, text, color}) => [x, y, text, color]);
    }

    function linkOf(entity: Entity): Entity {
        return componentOf(entityManager, entity, Children).children.find(child => entityManager.hasComponent(child, UiRichTextLink))!;
    }

    function chosen(): string[] {
        return world.resources.get(UiEvents).of("choose").map(event => `${entityManager.nameOf(event.target)} ${event.id}`);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld(SYSTEMS, SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    function page(children: readonly Entity[], ...components: readonly Component[]): Entity {
        const created = entityManager.createEntity("page", [new UiLayout(), ...components]);
        attachChildren(entityManager, created, children);
        spawnRoot(entityManager, [created]);
        return created;
    }

    test("the height follows the width, the next node sits below, and new spans lay out again", () => {
        const text = richText([{text: "one two three "}, {text: "four", font: "code"}]), after = richText([{text: "end"}]);
        page([text, after], fixedWidth(PARAGRAPH_WIDTH));
        world.step();
        expect([rectOf(entityManager, text), rectOf(entityManager, after)]).toEqual([[0, 0, PARAGRAPH_WIDTH, 2], [0, 2, PARAGRAPH_WIDTH, 1]]);
        componentOf(entityManager, text, UiRichText).spans = [{text: "one"}];
        world.step();
        expect([rectOf(entityManager, text)[3], rectOf(entityManager, after)[1]]).toEqual([1, 1]);
    });

    test("each span draws in its colours on its line, code in fixed columns and prose in the font", () => {
        world.resources.getOrCreate(UiLayoutHooks).text = FAKE_TEXT_METRICS;
        page([richText([{text: "Wi ", foreground: TextColor.RED}, {text: "Wi", font: "code", foreground: TextColor.GREEN, background: TextColor.BLUE}])]);
        world.step();
        expect(drawn(UI_DRAW_FONT_TEXT)).toEqual([[0, 0, "Wi ", TextColor.RED]]);
        expect(drawn(UI_DRAW_TEXT)).toEqual([[3, 0, "Wi", TextColor.GREEN]]);
        expect(drawnCommandsOf(world.resources.get(UiDrawList)).filter(command => command.kind === UI_DRAW_FILL).map(({x, width, color}) => [x, width, color])).toEqual([[3, 2, TextColor.BLUE]]);
    });

    test("a link that wraps can be hovered and clicked on each of its lines, and chooses its link for the text", () => {
        const text = richText(LINKED), theme = builtInUiRichTextTheme();
        page([text], fixedWidth(PARAGRAPH_WIDTH));
        settle();
        expect(drawn(UI_DRAW_TEXT)).toEqual([[0, 0, "see the", TextColor.DEFAULT], [0, 1, "guide pages", theme.linkForeground], [0, 2, "now", TextColor.DEFAULT]]);
        componentOf(entityManager, text, UiRichText).spans = [{text: "see "}, {text: "the guide pages", link: "guide.md"}, {text: " now"}];
        settle();
        const link = linkOf(text);
        expect([rectOf(entityManager, link), componentOf(entityManager, link, Children).children.map(piece => rectOf(entityManager, piece))]).toEqual([[4, 0, 3, 1], [[0, 1, 11, 1]]]);
        for (const [x, y] of [[5, 0], [9, 1]]) {
            stepWith(world, [pointerAt("pointerMove", x, y)]);
            const fills = drawnCommandsOf(world.resources.get(UiDrawList)).filter(command => command.kind === UI_DRAW_FILL);
            expect(fills.map(fill => [fill.x, fill.y, fill.width, fill.color])).toEqual([[4, 0, 3, theme.hoveredLinkBackground], [0, 1, 11, theme.hoveredLinkBackground]]);
            stepWith(world, clickAt(x, y));
            expect(chosen()).toEqual(["text guide.md"]);
        }
        stepWith(world, clickAt(1, 0));
        expect(chosen()).toEqual([]);
    });

    test("tab reaches each link once, shows it focused, and enter chooses it", () => {
        page([richText([{text: "the guide pages", link: "a"}, {text: " or "}, {text: "b", link: "b"}])], fixedWidth(PARAGRAPH_WIDTH));
        settle();
        const visited: string[] = [];
        for (let press = 0; press < TWICE; press++) {
            stepWith(world, tapKey(Key.Tab));
            visited.push(drawnCommandsOf(world.resources.get(UiDrawList)).filter(command => command.color === builtInUiRichTextTheme().focusedLinkBackground).map(({y}) => y).join(" "));
            stepWith(world, tapKey(Key.Enter));
            visited.push(...chosen());
        }
        expect(visited).toEqual(["0 1", "text a", "1", "text b"]);
    });

    test("links keep their entities and the focus when the text changes around them, and go when they are gone", () => {
        const text = richText(LINKED);
        page([text]);
        settle();
        const link = linkOf(text);
        world.resources.get(UiFocus).focus(link);
        componentOf(entityManager, text, UiRichText).spans = [{text: "the "}, {text: "new guide", link: "guide.md"}];
        settle();
        expect([linkOf(text), world.resources.get(UiFocus).focused, rectOf(entityManager, link)]).toEqual([link, link, [4, 0, 9, 1]]);
        componentOf(entityManager, text, UiRichText).spans = [{text: "no link"}];
        settle();
        expect(entityManager.exists(link)).toBe(false);
    });

    test("a scaled text wraps, draws and is clicked in its own units", () => {
        const text = richText([{text: "ab "}, {text: "cd", link: "x"}], scaled(TWICE));
        page([text], fixedWidth(PARAGRAPH_WIDTH));
        settle();
        expect(rectOf(entityManager, text)).toEqual([0, 0, PARAGRAPH_WIDTH / TWICE, 1]);
        stepWith(world, clickAt(4 * TWICE, 1));
        expect(chosen()).toEqual(["text x"]);
    });

    test("only the visible lines of a scrolled page are drawn, and unchanged frames build no draw list", () => {
        const texts = Array.from({length: PARAGRAPHS}, (_, i) => richText([{text: `line ${i}\nsecond`}]));
        const view = page(texts, new UiScroll(), fixedSize(PARAGRAPH_WIDTH, VIEW_HEIGHT));
        settle();
        const lines = () => drawn(UI_DRAW_TEXT).map(([, , text]) => text).filter(text => text.trim().length > 1);
        expect(lines()).toEqual(["line 0", "second", "line 1", "second"]);
        componentOf(entityManager, view, UiScroll).scrollY = 3;
        settle();
        expect(lines()).toEqual(["second", "line 2", "second", "line 3"]);
        const list = world.resources.get(UiDrawList), version = list.version, stamp = world.changeStamps.current;
        world.step();
        const parts = new EntityQuery(world, [UiRect]).stream({optional: {rect: UiRect, text: UiText, state: UiRichTextState}}, {filterLastUpdated: stamp});
        expect([list.version, parts.hasAny()]).toEqual([version, false]);
    });

    test("after a reload each link is there once and can be chosen", () => {
        page([richText(LINKED)], fixedWidth(PARAGRAPH_WIDTH));
        settle();
        const counts = entityCounts(world);
        ({world, entityManager} = reloadedUiWorld(world, SYSTEMS, SCREEN_WIDTH, SCREEN_HEIGHT));
        settle();
        expect(entityCounts(world)).toEqual(counts);
        const [x, y] = rectOf(entityManager, linkOf(entitiesByName(world).get("text")![0]));
        stepWith(world, clickAt(x, y));
        expect(chosen()).toEqual(["text guide.md"]);
    });
});
