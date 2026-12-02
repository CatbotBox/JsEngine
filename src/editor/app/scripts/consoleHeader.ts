import {System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiEvents, UiText, UiTextField, UiToggle} from "@jsengine/engine/ui";
import type {EditorConsoleLevel} from "../../editorProtocol";
import type {ConsoleLevelCounts} from "../../model/consoleLog";
import type {ConsoleToggles} from "../../model/consoleToggles";
import {CONSOLE_LEVEL_LABELS} from "../../model/consoleViewState";
import type {ConsoleViewState} from "../../model/consoleViewState";
import {EditorAppDockSystem} from "./appDock";
import {EditorAppConsoleClear, EditorAppConsoleCollapse, EditorAppConsoleLevelToggle, EditorAppConsoleSearch} from "./components";
import {EditorAppConsolePanel} from "./consolePanelState";
import {consoleLevelNamed, ConsoleToggleMemory} from "./consoleToggleMemory";
import {EditorAppProject} from "./editorAppProject";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppGameInputSystem} from "./gameInput";
import {EditorAppProjectWorldSystem} from "./projectWorld";
import {EditorAppTextPromptSystem} from "./textPrompt";
import {EditorAppToolbarSystem} from "./toolbar";

const INCLUDE_DISABLED = true;
const ALSO_DISABLED = {includeDisabled: INCLUDE_DISABLED};
const CLICKABLE = {includeEntity: true as const};
const LEVEL_TOGGLES = {read: {level: EditorAppConsoleLevelToggle, toggle: UiToggle}, write: {text: UiText}};
const COLLAPSE_TOGGLES = {read: {toggle: UiToggle}};
const RESTORED_LEVEL_TOGGLES = {read: {level: EditorAppConsoleLevelToggle}, write: {toggle: UiToggle}};
const RESTORED_COLLAPSE_TOGGLES = {write: {toggle: UiToggle}};
const SEARCH_FIELDS = {read: {field: UiTextField}};
const CLEAR_BUTTONS = {read: {clear: EditorAppConsoleClear}};

export function consoleLevelToggleLabel(level: EditorConsoleLevel, counts: ConsoleLevelCounts): string {
    return `${CONSOLE_LEVEL_LABELS[level]} ${counts[level]}`;
}

export class EditorAppConsoleHeaderSystem extends System {
    private readonly _levelToggles = this.createEntityQuery([EditorAppConsoleLevelToggle, UiToggle, UiText]);
    private readonly _collapseToggles = this.createEntityQuery([EditorAppConsoleCollapse, UiToggle]);
    private readonly _searchFields = this.createEntityQuery([EditorAppConsoleSearch, UiTextField]);
    private readonly _clearButtons = this.createEntityQuery([EditorAppConsoleClear]);
    private _memory!: ConsoleToggleMemory;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppDockSystem, EditorAppGameInputSystem, EditorAppProjectWorldSystem, EditorAppTextPromptSystem, EditorAppToolbarSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._levelToggles);
        this.requireAnyForUpdate(this._collapseToggles);
        this.requireAnyForUpdate(this._searchFields);
        this.requireAnyForUpdate(this._clearButtons);
        this._memory = new ConsoleToggleMemory(editorAppStorageOf(this.world));
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const log = resources.getOrCreate(EditorAppProject).console.log;
        const view = resources.getOrCreate(EditorAppConsolePanel).view;
        const events = resources.tryGet(UiEvents);
        if (!this._memory.restored) this.restoreToggles(this._memory.restore());
        if (events !== undefined) this._clearButtons.stream(CLEAR_BUTTONS, CLICKABLE).consume(({entity}) => {
            if (events.clicked(entity)) log.clear();
        });
        this._collapseToggles.stream(COLLAPSE_TOGGLES, ALSO_DISABLED).consume(({toggle}) => {
            if (toggle.on !== view.collapsed) view.toggleCollapsed();
        });
        this._searchFields.stream(SEARCH_FIELDS, ALSO_DISABLED).consume(({field}) => {
            view.setSearch(field.text);
        });
        this.showLevelToggles(view, view.counts(log));
        this._memory.remember(view);
    }

    private restoreToggles(toggles: ConsoleToggles): void {
        this._levelToggles.stream(RESTORED_LEVEL_TOGGLES, ALSO_DISABLED).consume(({level, toggle}) => {
            toggle.on = !toggles.hiddenLevels.includes(consoleLevelNamed(level.level));
        });
        this._collapseToggles.stream(RESTORED_COLLAPSE_TOGGLES, ALSO_DISABLED).consume(({toggle}) => {
            toggle.on = toggles.collapsed;
        });
    }

    private showLevelToggles(view: ConsoleViewState, counts: ConsoleLevelCounts): void {
        this._levelToggles.stream(LEVEL_TOGGLES, ALSO_DISABLED).consume(({level, toggle, text}) => {
            const shownLevel = consoleLevelNamed(level.level);
            if (toggle.on !== view.shows(shownLevel)) view.toggleLevel(shownLevel);
            const label = consoleLevelToggleLabel(shownLevel, counts);
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }
}
