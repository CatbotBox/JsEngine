import {readFileSync} from "fs";
import {join} from "path";
import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Component, ComponentCtor, Entity} from "@jsengine/engine/core";
import {EntityQuery} from "@jsengine/engine/core";
import {TextColor} from "@jsengine/engine/rendering";
import {UiBox, UiButton, UiListRow, UiSize, UiText, UiTextField, uiTextMetricsOf, UiToggle} from "@jsengine/engine/ui";
import {UI_HAIRLINE_EDGES, UiBoxPaint, UiBoxPaintRules} from "@jsengine/engine/ui/boxPaint";
import {AppUiTestWorld} from "./appUiTestWorld";
import {consoleCountWidth} from "./consoleHeader";
import {EditorAppConsolePanel} from "./consolePanelState";
import {ConsoleTestWorld} from "./consoleTestHarness";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppConsoleFilterLook} from "./editorAppLook";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_RULE_COLORS, NATIVE_DARK_INPUT_COLORS} from "./editorCssColors";
import {EDITOR_CSS_SPACING_REM as rem, WINDOW_SPACING} from "./editorCssSpacing";
import {EditorAppProject} from "./editorAppProject";

const DOM_EDITOR_CSS = join(__dirname, "..", "..", "launch", "editor.css");
const LOGGED_MS = 1_700_000_000_000;
const NO_UI_HOST = undefined;
const DIVIDER_RULE = /\n\.console-entry \{[^}]*border-bottom: 1px solid #([0-9a-f]{6});/;
const HEX_RADIX = 16;

function cssRuleOf(selector: string): string {
    return new RegExp(`\\n${selector.replace(/[.:]/g, "\\$&")} \\{([^}]*)\\}`).exec(readFileSync(DOM_EDITOR_CSS, "utf8"))?.[1] ?? "";
}

describe("the editor app's Console header and rows in the window look", () => {
    let consoleWorld: ConsoleTestWorld;
    let app: AppUiTestWorld;
    let project: EditorAppProject;
    let filters: EditorAppConsoleFilterLook;

    function component<T extends Component>(entity: Entity, ctor: ComponentCtor<T>): T {
        return app.component(entity, ctor);
    }

    function log(level: "log" | "info" | "warn" | "error", text: string): void {
        project.console.receive({kind: "console", level, text, timeMs: LOGGED_MS});
    }

    function shownTexts(): string[] {
        return consoleWorld.shownRows().map(row => row.parts.text);
    }

    beforeEach(async () => {
        consoleWorld = new ConsoleTestWorld(new MemoryPlatform(), NO_UI_HOST, "pixels");
        app = new AppUiTestWorld(consoleWorld.world);
        project = consoleWorld.world.resources.getOrCreate(EditorAppProject);
        filters = editorAppLookOf(consoleWorld.world).consoleFiltersOrNone!;
        await app.settle();
    });

    test("the DOM's console filter and count rules give the window look's sizes", () => {
        expect([cssRuleOf(".console-filter").includes(`gap: ${rem.consoleFilterGap}rem`), cssRuleOf(".console-count").includes(`min-width: ${rem.consoleCountMinWidth}rem`),
            cssRuleOf(".console-count").includes(`padding: 0 ${rem.consoleCountPaddingX}rem`), cssRuleOf(".console-count").includes(`font-size: ${rem.consoleCountFontSize}em`),
            cssRuleOf(".console-search").includes(`flex: 0 1 ${rem.consoleSearchWidth}rem`), cssRuleOf(".console-search").includes(`min-width: ${rem.consoleSearchMinWidth}rem`)])
            .toEqual([true, true, true, true, true, true]);
        expect(parseInt(DIVIDER_RULE.exec(readFileSync(DOM_EDITOR_CSS, "utf8"))?.[1] ?? "", HEX_RADIX)).toBe(TextColor.rgbOf(EDITOR_CSS_RULE_COLORS.consoleEntryBorder));
    });

    test("level filters are buttons with their count in a pill after the label; the cells look's toggles are hidden", async () => {
        log("warn", "careful");
        log("warn", "careful again");
        await app.settle();
        const entityManager = consoleWorld.world.entityManager;
        const warnings = consoleWorld.entity("consoleFilterWarnings"), count = consoleWorld.entity("consoleFilterWarningsCount"), pill = consoleWorld.entity("consoleFilterWarningsPill");
        const width = consoleCountWidth(2, filters, uiTextMetricsOf(consoleWorld.world));
        expect([component(warnings, UiText).text, component(warnings, UiText).trailingColumns]).toEqual(["Warnings", filters.countGap + width]);
        expect([component(count, UiText).text, component(count, UiText).foreground, component(count, UiSize).width]).toEqual(["2", css.warning, width]);
        expect([component(pill, UiBox).background, component(pill, UiSize).width, component(pill, UiSize).height]).toEqual([css.background, width, WINDOW_SPACING.consoleCountHeight]);
        expect(["consoleLevelWarnings", "consoleCollapse"].map(name => entityManager.isEnabled(consoleWorld.entity(name)))).toEqual([false, false]);
        expect([entityManager.isEnabled(warnings), entityManager.isEnabled(consoleWorld.entity("consoleCollapseButton"))]).toEqual([true, true]);
    });

    test("a filter click hides its level and dims the whole button, as the DOM's 55 % opacity does; a click on its count pill counts too", async () => {
        log("log", "loaded");
        log("error", "boom");
        await app.settle();
        const errors = consoleWorld.entity("consoleFilterErrors"), view = consoleWorld.world.resources.get(EditorAppConsolePanel).view;
        await app.click(errors);
        const button = component(errors, UiButton);
        expect([view.shows("error"), shownTexts()]).toEqual([false, ["loaded"]]);
        expect([button.foreground, button.background, button.borderColor]).toEqual([filters.hidden.foreground, filters.hidden.background, filters.hidden.borderColor]);
        expect([component(consoleWorld.entity("consoleFilterErrorsPill"), UiBox).background, component(consoleWorld.entity("consoleFilterErrorsCount"), UiText).foreground])
            .toEqual([filters.hidden.countBackground, filters.hidden.counts.error]);
        expect(component(consoleWorld.entity("consoleLevelErrors"), UiToggle).on).toBe(false);
        await app.click(consoleWorld.entity("consoleFilterErrorsCount"));
        expect([view.shows("error"), shownTexts(), button.foreground]).toEqual([true, ["loaded", "boom"], filters.shown.foreground]);
    });

    test("Collapse is a button too, dimmed while off", async () => {
        log("log", "same");
        log("log", "same");
        await app.settle();
        const collapse = consoleWorld.entity("consoleCollapseButton");
        expect(component(collapse, UiButton).foreground).toBe(filters.hidden.foreground);
        await app.click(collapse);
        expect([consoleWorld.shownRows().map(row => `${row.parts.text}${row.parts.count}`), component(collapse, UiButton).foreground]).toEqual([["same2"], filters.shown.foreground]);
    });

    test("the search field keeps the DOM's 12rem on the right of the header", async () => {
        const search = consoleWorld.entity("consoleSearch"), size = component(search, UiSize);
        expect([size.widthMode, size.width, size.minWidth]).toEqual(["fixed", WINDOW_SPACING.consoleSearchWidth, WINDOW_SPACING.consoleSearchMinWidth]);
        expect(component(consoleWorld.entity("consoleSearchSpacer"), UiSize).widthMode).toBe("fill");
    });

    test("the search field has the native dark input's grey background, border and placeholder the DOM page shows", async () => {
        const search = consoleWorld.entity("consoleSearch");
        expect([component(search, UiBox).background, component(search, UiTextField).placeholderColor])
            .toEqual([NATIVE_DARK_INPUT_COLORS.background, NATIVE_DARK_INPUT_COLORS.placeholder]);
        const paints = consoleWorld.world.resources.get(UiBoxPaintRules).rules.filter(rule => consoleWorld.world.entityManager.hasComponent(search, rule.type));
        expect([paints[0].paint.hairlineColor, paints[0].paint.focusedHairlineColor]).toEqual([NATIVE_DARK_INPUT_COLORS.border, css.accent]);
    });

    test("a thin divider ends each entry, after its last line rather than between the lines of one message", async () => {
        log("info", "first line\nsecond line");
        log("log", "after");
        await app.settle();
        const entityManager = consoleWorld.world.entityManager, dividers = new Map<number, string>();
        new EntityQuery(consoleWorld.world, [UiListRow, UiBoxPaint]).stream({read: {row: UiListRow, paint: UiBoxPaint}}, {includeEntity: true}).forEach(({entity, row, paint}) => {
            if (entityManager.isEnabled(entity) && row.index >= 0) dividers.set(row.index, `${paint.hairlineEdges} ${paint.hairlineColor === EDITOR_CSS_RULE_COLORS.consoleEntryBorder}`);
        });
        expect([dividers.get(0), dividers.get(1), dividers.get(2)]).toEqual([`${UI_HAIRLINE_EDGES.none} true`, `${UI_HAIRLINE_EDGES.bottom} true`, `${UI_HAIRLINE_EDGES.bottom} true`]);
    });
});
