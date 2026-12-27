import {beforeEach, describe, expect, test} from "../../testing/harness";
import {componentOf, createUiTestWorld, drawnCommandsOf} from "../../testing/uiTestRig";
import {UiBox} from "../node/uiBox";
import type {Entity, EntityManager, World} from "../../core";
import {Color} from "../../rendering/color";
import {TextColor} from "../../rendering/textColor";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UI_DRAW_FILL, UI_DRAW_FONT_TEXT, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiLayoutHooks} from "../node/uiLayoutHooks";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import type {UiTextMetrics} from "../text/textMetrics";
import {UiTabs} from "./uiTabs";
import {UiTabsState} from "./uiTabsState";
import {UI_TABS_SYSTEMS} from "./uiTabsSystem";
import {DEFAULT_TAB_CLOSE_GLYPH, UiTabsTheme} from "./uiTabsTheme";

const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 8;
const SETTLE_STEPS = 3;
const UNDERLINE_RGB = Color.hex("#4fa3f7");
const STRIP_BORDER_RGB = Color.hex("#243041");
const UNDERLINE_ROWS = 0.25;
const HALF_UNIT_ADVANCE = 0.5;
const FONT_CARET_UNITS = 0.25;
const HALF_UNIT_METRICS: UiTextMetrics = {advanceOf: () => HALF_UNIT_ADVANCE, caretUnits: FONT_CARET_UNITS};
const CLOSABLE = true;
const TAB_PADDING_Y = 0.25;
const STRIP_PADDING_X = 0.5;
const TEXT_ROW = 1;
const PADDED_SIDES = 2;

describe("UiTabs look", () => {
    let world: World;
    let entityManager: EntityManager;
    let tabs: Entity;

    function createTabs(closable: boolean): void {
        tabs = entityManager.createEntity("tabs", [Object.assign(new UiTabs(), {titles: ["One", "Two"], closable})]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    function titleRect(index: number): UiRect {
        return componentOf(entityManager, componentOf(entityManager, tabs, UiTabsState).titles[index], UiRect);
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_TABS_SYSTEMS, UiDrawListSystem], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("an underline colour draws a fill along the bottom of the active title only, across its padding", () => {
        world.resources.insert(Object.assign(new UiTabsTheme(), {activeUnderlineColor: TextColor.packedRgb(UNDERLINE_RGB), activeUnderlineRows: UNDERLINE_ROWS}));
        createTabs(!CLOSABLE);
        const active = titleRect(0);
        expect(drawnCommandsOf(world.resources.get(UiDrawList)).filter(({kind, color}) => kind === UI_DRAW_FILL && color === (TextColor.packedRgb(UNDERLINE_RGB) as number)).map(({x, y, width, height}) => ({x, y, width, height})))
            .toEqual([{x: active.x, y: active.y + active.height - UNDERLINE_ROWS, width: active.width, height: UNDERLINE_ROWS}]);
    });

    test("the theme's vertical padding makes every title taller around its text, the strip padding insets the first title, and the strip's box takes the border colour", () => {
        world.resources.insert(Object.assign(new UiTabsTheme(), {paddingY: TAB_PADDING_Y, stripPaddingX: STRIP_PADDING_X, stripBorderColor: TextColor.packedRgb(STRIP_BORDER_RGB)}));
        createTabs(!CLOSABLE);
        const stripEntity = componentOf(entityManager, tabs, UiTabsState).strip, strip = componentOf(entityManager, stripEntity, UiRect);
        expect(componentOf(entityManager, stripEntity, UiBox).borderColor).toBe(TextColor.packedRgb(STRIP_BORDER_RGB));
        expect([titleRect(0).height, titleRect(1).height, titleRect(0).x - strip.x]).toEqual([TEXT_ROW + PADDED_SIDES * TAB_PADDING_Y, TEXT_ROW + PADDED_SIDES * TAB_PADDING_Y, STRIP_PADDING_X]);
    });

    test("with font metrics the close glyph is font text, measured and placed by its advance", () => {
        world.resources.getOrCreate(UiLayoutHooks).text = HALF_UNIT_METRICS;
        createTabs(CLOSABLE);
        const theme = new UiTabsTheme();
        const title = componentOf(entityManager, componentOf(entityManager, tabs, UiTabsState).titles[0], UiText);
        expect(title.trailingColumns).toBe(theme.closeGap + DEFAULT_TAB_CLOSE_GLYPH.length * HALF_UNIT_ADVANCE);
        const active = titleRect(0);
        const closes = drawnCommandsOf(world.resources.get(UiDrawList)).filter(({kind, color, width}) => kind === UI_DRAW_FONT_TEXT && color === (theme.closeColor as number) && width === HALF_UNIT_ADVANCE);
        expect(closes.map(command => command.x)).toEqual([active.x + active.width - theme.paddingX - HALF_UNIT_ADVANCE]);
    });
});
