import {Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {lineWidthUnits, UiBox, UiButton, UiEvents, UiSize, UiText, UiTextField, uiTextMetricsOf, UiToggle} from "@jsengine/engine/ui";
import type {UiTextMetrics} from "@jsengine/engine/ui";
import {EDITOR_CONSOLE_LEVELS} from "../../editorProtocol";
import type {EditorConsoleLevel} from "../../editorProtocol";
import type {ConsoleLevelCounts} from "../../model/consoleLog";
import type {ConsoleToggles} from "../../model/consoleToggles";
import {CONSOLE_LEVEL_LABELS} from "../../model/consoleViewState";
import type {ConsoleViewState} from "../../model/consoleViewState";
import type {DockPanelKind} from "../../project/dockPanelIds";
import {DOCK_PANEL_TITLES} from "../../project/dockPanelTitles";
import {EditorAppDockSystem} from "./appDock";
import {
    EditorAppConsoleClear, EditorAppConsoleCollapse, EditorAppConsoleCollapseButton, EditorAppConsoleCount, EditorAppConsoleCountPill, EditorAppConsoleLevelFilter,
    EditorAppConsoleLevelToggle, EditorAppConsoleSearch, EditorAppPanel,
} from "./components";
import {EditorAppConsolePanel} from "./consolePanelState";
import {consoleLevelNamed, ConsoleToggleMemory} from "./consoleToggleMemory";
import {showDockPanelTitle} from "./dockPanelTitle";
import {editorAppLookOf} from "./editorAppLook";
import type {EditorAppConsoleFilterColors, EditorAppConsoleFilterLook} from "./editorAppLook";
import {EditorAppProject} from "./editorAppProject";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppGameInputSystem} from "./gameInput";
import {EditorAppProjectWorldSystem} from "./projectWorld";
import {EditorAppTextPromptSystem} from "./textPrompt";
import {EditorAppToolbarSystem} from "./toolbar";

const INCLUDE_DISABLED = true;
const ALSO_DISABLED = {includeDisabled: INCLUDE_DISABLED};
const CLICKABLE = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};
const LEVEL_TOGGLES = {read: {level: EditorAppConsoleLevelToggle}, write: {toggle: UiToggle, text: UiText}};
const COLLAPSE_TOGGLES = {write: {toggle: UiToggle}};
const LEVEL_FILTERS = {read: {filter: EditorAppConsoleLevelFilter}, write: {button: UiButton, text: UiText}};
const COLLAPSE_BUTTONS = {read: {marker: EditorAppConsoleCollapseButton}, write: {button: UiButton}};
const COUNT_PILLS = {read: {pill: EditorAppConsoleCountPill}, write: {box: UiBox, size: UiSize}};
const COUNTS = {read: {count: EditorAppConsoleCount}, write: {text: UiText, size: UiSize}};
const SEARCH_FIELDS = {read: {field: UiTextField}};
const SEARCH_LOOKS = {write: {field: UiTextField}};
const CLEAR_BUTTONS = {read: {clear: EditorAppConsoleClear}};
const COUNT_ROWS = 1;
const CONSOLE_PANEL: DockPanelKind = "console";
const NO_PROBLEMS = 0;
const PADDED_SIDES = 2;

export function consoleLevelToggleLabel(level: EditorConsoleLevel, counts: ConsoleLevelCounts): string {
    return `${CONSOLE_LEVEL_LABELS[level]} ${counts[level]}`;
}

export function consoleTabTitle(counts: ConsoleLevelCounts): string {
    const problems = counts.error + counts.warn;
    return problems === NO_PROBLEMS ? DOCK_PANEL_TITLES.console : `${DOCK_PANEL_TITLES.console} (${problems})`;
}

export function consoleCountWidth(count: number, filters: EditorAppConsoleFilterLook, metrics: UiTextMetrics): number {
    return Math.max(filters.countMinWidth, lineWidthUnits(String(count), metrics)) + PADDED_SIDES * filters.countPaddingX;
}

function painted(button: UiButton, colors: EditorAppConsoleFilterColors): boolean {
    if (button.foreground === colors.foreground && button.background === colors.background && button.borderColor === colors.borderColor) return false;
    button.foreground = colors.foreground;
    button.background = colors.background;
    button.borderColor = colors.borderColor;
    return true;
}

function filterColorsOf(filters: EditorAppConsoleFilterLook, shown: boolean): EditorAppConsoleFilterColors {
    return shown ? filters.shown : filters.hidden;
}

export class EditorAppConsoleHeaderSystem extends EditorAppSystem {
    private readonly _levelToggles = this.createEntityQuery([EditorAppConsoleLevelToggle, UiToggle, UiText]);
    private readonly _collapseToggles = this.createEntityQuery([EditorAppConsoleCollapse, UiToggle]);
    private readonly _levelFilters = this.createEntityQuery([EditorAppConsoleLevelFilter, UiButton, UiText]);
    private readonly _collapseButtons = this.createEntityQuery([EditorAppConsoleCollapseButton, UiButton]);
    private readonly _countPills = this.createEntityQuery([EditorAppConsoleCountPill, UiBox, UiSize]);
    private readonly _counts = this.createEntityQuery([EditorAppConsoleCount, UiText, UiSize]);
    private readonly _searchFields = this.createEntityQuery([EditorAppConsoleSearch, UiTextField]);
    private readonly _clearButtons = this.createEntityQuery([EditorAppConsoleClear]);
    private readonly _panels = this.createEntityQuery([EditorAppPanel]);
    private readonly _countWidths = new Map<EditorConsoleLevel, number>();
    private _memory!: ConsoleToggleMemory;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppDockSystem, EditorAppGameInputSystem, EditorAppProjectWorldSystem, EditorAppTextPromptSystem, EditorAppToolbarSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._levelToggles);
        this.requireAnyForUpdate(this._collapseToggles);
        this.requireAnyForUpdate(this._levelFilters);
        this.requireAnyForUpdate(this._collapseButtons);
        this.requireAnyForUpdate(this._searchFields);
        this.requireAnyForUpdate(this._clearButtons);
        this._memory = new ConsoleToggleMemory(editorAppStorageOf(this.world));
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const log = resources.getOrCreate(EditorAppProject).console.log;
        const view = resources.getOrCreate(EditorAppConsolePanel).view;
        const events = resources.tryGet(UiEvents);
        if (!this._memory.restored) restoreView(view, this._memory.restore());
        if (events !== undefined) this.follow(events, view, () => log.clear());
        this._searchFields.stream(SEARCH_FIELDS, ALSO_DISABLED).consume(({field}) => {
            view.setSearch(field.text);
        });
        showDockPanelTitle(this.world, this._panels, CONSOLE_PANEL, consoleTabTitle(log.levelCounts));
        const counts = view.counts(log);
        this.showToggles(view, counts);
        const filters = editorAppLookOf(this.world).consoleFiltersOrNone;
        if (filters !== undefined) {
            this.showFilters(view, counts, filters);
            this.showSearchLook(filters);
        }
        this._memory.remember(view);
    }

    private showSearchLook(filters: EditorAppConsoleFilterLook): void {
        this._searchFields.stream(SEARCH_LOOKS, ALSO_DISABLED).consume(({field}) => {
            if (field.placeholderColor === filters.searchPlaceholder) return Unchanged;
            field.placeholderColor = filters.searchPlaceholder;
            return undefined;
        });
    }

    private follow(events: UiEvents, view: ConsoleViewState, clear: () => void): void {
        this._clearButtons.stream(CLEAR_BUTTONS, CLICKABLE).consume(({entity}) => {
            if (events.clicked(entity)) clear();
        });
        this._levelToggles.stream({read: {level: EditorAppConsoleLevelToggle, toggle: UiToggle}}, CLICKABLE).consume(({entity, level, toggle}) => {
            const shownLevel = consoleLevelNamed(level.level);
            if (events.changed(entity) && toggle.on !== view.shows(shownLevel)) view.toggleLevel(shownLevel);
        });
        this._collapseToggles.stream({read: {toggle: UiToggle}}, CLICKABLE).consume(({entity, toggle}) => {
            if (events.changed(entity) && toggle.on !== view.collapsed) view.toggleCollapsed();
        });
        this._levelFilters.stream({read: {filter: EditorAppConsoleLevelFilter}}, CLICKABLE).consume(({entity, filter}) => {
            if (events.clicked(entity)) view.toggleLevel(consoleLevelNamed(filter.level));
        });
        this._collapseButtons.stream({}, CLICKABLE).consume(({entity}) => {
            if (events.clicked(entity)) view.toggleCollapsed();
        });
    }

    private showToggles(view: ConsoleViewState, counts: ConsoleLevelCounts): void {
        this._levelToggles.stream(LEVEL_TOGGLES, ALSO_DISABLED).consume(({level, toggle, text}) => {
            const shownLevel = consoleLevelNamed(level.level);
            const label = consoleLevelToggleLabel(shownLevel, counts), on = view.shows(shownLevel);
            if (text.text === label && toggle.on === on) return Unchanged;
            text.text = label;
            toggle.on = on;
            return undefined;
        });
        this._collapseToggles.stream(COLLAPSE_TOGGLES, ALSO_DISABLED).consume(({toggle}) => {
            if (toggle.on === view.collapsed) return Unchanged;
            toggle.on = view.collapsed;
            return undefined;
        });
    }

    private showFilters(view: ConsoleViewState, counts: ConsoleLevelCounts, filters: EditorAppConsoleFilterLook): void {
        const metrics = uiTextMetricsOf(this.world), widths = this._countWidths;
        for (const level of EDITOR_CONSOLE_LEVELS) widths.set(level, consoleCountWidth(counts[level], filters, metrics));
        this._levelFilters.stream(LEVEL_FILTERS, ALSO_DISABLED).consume(({filter, button, text}) => {
            const level = consoleLevelNamed(filter.level), label = CONSOLE_LEVEL_LABELS[level], trailing = filters.countGap + widths.get(level)!;
            const buttonPainted = painted(button, filterColorsOf(filters, view.shows(level)));
            if (text.text === label && text.trailingColumns === trailing) return buttonPainted ? undefined : Unchanged;
            text.text = label;
            text.trailingColumns = trailing;
            return undefined;
        });
        this._collapseButtons.stream(COLLAPSE_BUTTONS, ALSO_DISABLED).consume(({button}) => painted(button, filterColorsOf(filters, view.collapsed)) ? undefined : Unchanged);
        this._countPills.stream(COUNT_PILLS, ALSO_DISABLED).consume(({pill, box, size}) => {
            const level = consoleLevelNamed(pill.level), width = widths.get(level)!, background = filterColorsOf(filters, view.shows(level)).countBackground;
            if (box.background === background && box.cornerRadius === filters.countCornerRadius && size.width === width && size.height === filters.countHeight) return Unchanged;
            box.background = background;
            box.cornerRadius = filters.countCornerRadius;
            size.width = width;
            size.height = filters.countHeight;
            return undefined;
        });
        this._counts.stream(COUNTS, ALSO_DISABLED).consume(({count, text, size}) => {
            const level = consoleLevelNamed(count.level), shown = String(counts[level]), width = widths.get(level)!;
            const foreground = filterColorsOf(filters, view.shows(level)).counts[level];
            if (text.text === shown && text.foreground === foreground && size.width === width && size.height === COUNT_ROWS) return Unchanged;
            text.text = shown;
            text.foreground = foreground;
            size.width = width;
            size.height = COUNT_ROWS;
            return undefined;
        });
    }
}

function restoreView(view: ConsoleViewState, toggles: ConsoleToggles): void {
    for (const level of EDITOR_CONSOLE_LEVELS) {
        if (view.shows(level) === toggles.hiddenLevels.includes(level)) view.toggleLevel(level);
    }
    if (view.collapsed !== toggles.collapsed) view.toggleCollapsed();
}
