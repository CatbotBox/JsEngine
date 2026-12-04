import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiBox} from "../node/uiBox";
import {UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_FONT_TEXT, UI_DRAW_HEIGHT, UI_DRAW_WIDTH, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import type {UiTextMetrics} from "../text/textMetrics";
import {UiTabs} from "./uiTabs";
import {UiTabsState} from "./uiTabsState";
import {UI_TABS_SYSTEMS} from "./uiTabsSystems";
import {DEFAULT_TAB_CLOSE_GLYPH, UiTabsTheme} from "./uiTabsTheme";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 8;
const SETTLE_STEPS = 3;
const UNDERLINE_RGB = 0x4fa3f7;
const STRIP_BORDER_RGB = 0x243041;
const UNDERLINE_ROWS = 0.25;
const HALF_UNIT_ADVANCE = 0.5;
const FONT_CARET_UNITS = 0.25;
const HALF_UNIT_METRICS: UiTextMetrics = {advanceOf: () => HALF_UNIT_ADVANCE, caretUnits: FONT_CARET_UNITS};
const CLOSABLE = true;
const TAB_PADDING_Y = 0.25;
const STRIP_PADDING_X = 0.5;
const TEXT_ROW = 1;
const PADDED_SIDES = 2;

interface DrawnCommand {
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

function commandsOf(list: UiDrawList, kind: number, color: TextColor | undefined): DrawnCommand[] {
    const found: DrawnCommand[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== kind || (color !== undefined && list.colors[command] !== (color as number))) continue;
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
        found.push({x: geometry[base + UI_DRAW_X], y: geometry[base + UI_DRAW_Y], width: geometry[base + UI_DRAW_WIDTH], height: geometry[base + UI_DRAW_HEIGHT]});
    }
    return found;
}

describe("UiTabs look", () => {
    let world: World;
    let entityManager: EntityManager;
    let tabs: Entity;

    function createTabs(closable: boolean): void {
        tabs = entityManager.createEntity("tabs", [Object.assign(new UiTabs(), {titles: ["One", "Two"], closable})]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    function titleRect(index: number): UiRect {
        return component(entityManager, component(entityManager, tabs, UiTabsState).titles[index], UiRect);
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_TABS_SYSTEMS, UiDrawListSystem]);
        entityManager = world.entityManager;
        const screenSize = component(entityManager, entityManager.createEntity("camera", [new Camera()]), ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("an underline colour draws a fill along the bottom of the active title only, across its padding", () => {
        world.resources.insert(Object.assign(new UiTabsTheme(), {activeUnderlineColor: TextColor.packedRgb(UNDERLINE_RGB), activeUnderlineRows: UNDERLINE_ROWS}));
        createTabs(!CLOSABLE);
        const active = titleRect(0);
        expect(commandsOf(world.resources.get(UiDrawList), UI_DRAW_FILL, TextColor.packedRgb(UNDERLINE_RGB)))
            .toEqual([{x: active.x, y: active.y + active.height - UNDERLINE_ROWS, width: active.width, height: UNDERLINE_ROWS}]);
    });

    test("the theme's vertical padding makes every title taller around its text, and the strip padding insets the first title", () => {
        world.resources.insert(Object.assign(new UiTabsTheme(), {paddingY: TAB_PADDING_Y, stripPaddingX: STRIP_PADDING_X}));
        createTabs(!CLOSABLE);
        const strip = component(entityManager, component(entityManager, tabs, UiTabsState).strip, UiRect);
        expect([titleRect(0).height, titleRect(1).height, titleRect(0).x - strip.x]).toEqual([TEXT_ROW + PADDED_SIDES * TAB_PADDING_Y, TEXT_ROW + PADDED_SIDES * TAB_PADDING_Y, STRIP_PADDING_X]);
    });

    test("the strip's box takes the theme's border colour", () => {
        world.resources.insert(Object.assign(new UiTabsTheme(), {stripBorderColor: TextColor.packedRgb(STRIP_BORDER_RGB)}));
        createTabs(!CLOSABLE);
        expect(component(entityManager, component(entityManager, tabs, UiTabsState).strip, UiBox).borderColor).toBe(TextColor.packedRgb(STRIP_BORDER_RGB));
    });

    test("with font metrics the close glyph is font text, measured and placed by its advance", () => {
        world.resources.getOrCreate(UiLayoutHooks).text = HALF_UNIT_METRICS;
        createTabs(CLOSABLE);
        const theme = new UiTabsTheme();
        const title = component(entityManager, component(entityManager, tabs, UiTabsState).titles[0], UiText);
        expect(title.trailingColumns).toBe(theme.closeGap + DEFAULT_TAB_CLOSE_GLYPH.length * HALF_UNIT_ADVANCE);
        const active = titleRect(0);
        const closes = commandsOf(world.resources.get(UiDrawList), UI_DRAW_FONT_TEXT, theme.closeColor).filter(command => command.width === HALF_UNIT_ADVANCE);
        expect(closes.map(command => command.x)).toEqual([active.x + active.width - theme.paddingX - HALF_UNIT_ADVANCE]);
    });
});
