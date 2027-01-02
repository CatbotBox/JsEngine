import {Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {NO_ROW_INDEX, selectListRows, UiEvents, UiList, UiListSelection, UiListState, UiRect, UiScroll} from "@jsengine/engine/ui";
import type {ConsoleLog} from "../../model/consoleLog";
import {EditorAppConsole} from "./components";
import {ConsoleFollow} from "./consoleFollow";
import {EditorAppConsoleHeaderSystem} from "./consoleHeader";
import {consoleListLines, expandedStacks, remappedLineIndices} from "./consoleLines";
import type {ConsoleListLine} from "./consoleLines";
import {EditorAppConsolePanel} from "./consolePanelState";
import {openCodeNamedIn} from "./codeOpening";
import {actOnConsoleRows} from "./consoleRowActions";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";

const NO_ENTRY_ID = 0;
const NOT_SEEN = -1;
const INCLUDE_DISABLED = true;
const LIST_COMPONENTS = {read: {scroll: UiScroll, rect: UiRect}, write: {list: UiList, state: UiListState}};
const EVERY_LIST = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

function lastEntryIdOf(log: ConsoleLog): number {
    const entries = log.entries;
    return entries.length === 0 ? NO_ENTRY_ID : entries[entries.length - 1].id;
}

export class EditorAppConsoleListSystem extends EditorAppSystem {
    private readonly _lists = this.createEntityQuery([EditorAppConsole, UiList, UiListState, UiListSelection, UiScroll, UiRect]);
    private readonly _follow = new ConsoleFollow();
    private _shownLastId = NOT_SEEN;
    private _shownCount = NOT_SEEN;
    private _shownFilterChanges = NOT_SEEN;
    private _shownExpansionChanges = NOT_SEEN;
    private _shownMappedStacks = NOT_SEEN;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppConsoleHeaderSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lists);
    }

    onUpdate(): void {
        const resources = this.world.resources;
        const panel = resources.getOrCreate(EditorAppConsolePanel);
        const events = resources.tryGet(UiEvents), project = resources.getOrCreate(EditorAppProject);
        if (events !== undefined) actOnConsoleRows(this.entityManager, events, panel, {
            openBlueprint: source => project.blueprints.reveal(source.path, source.nodeId),
            openCode: text => openCodeNamedIn(project, text),
        });
        const previous = panel.lines;
        const rebuilt = this.rebuildLines(project, panel);
        const lines = panel.lines;
        this._lists.stream(LIST_COMPONENTS, EVERY_LIST).consume(({entity, scroll, rect, list, state}) => {
            if (rebuilt) {
                list.rowCount = lines.length;
                this.keepSelectedLines(entity, previous, lines);
            }
            this._follow.follow(entity, list, scroll, rect, state);
            return rebuilt ? undefined : Unchanged;
        });
    }

    private rebuildLines(project: EditorAppProject, panel: EditorAppConsolePanel): boolean {
        const log = project.console.log, view = panel.view;
        const filtersChanged = view.filterChanges !== this._shownFilterChanges;
        const logChanged = lastEntryIdOf(log) !== this._shownLastId || log.entries.length !== this._shownCount;
        const linesChanged = view.expansionChanges !== this._shownExpansionChanges || panel.stacks.mapped !== this._shownMappedStacks;
        if (!filtersChanged && !logChanged && !linesChanged) return false;
        if (filtersChanged) this._follow.followAgain();
        this._shownLastId = lastEntryIdOf(log);
        this._shownCount = log.entries.length;
        this._shownFilterChanges = view.filterChanges;
        this._shownExpansionChanges = view.expansionChanges;
        const rows = view.rows(log.entries);
        view.forgetExpandedExcept(new Set(rows.map(row => row.key)));
        panel.stacks.keepOnly(expandedStacks(rows, view));
        panel.lines = consoleListLines(rows, view, stack => panel.stacks.linesOf(stack, project.stackMapper));
        panel.linesVersion++;
        this._shownMappedStacks = panel.stacks.mapped;
        return true;
    }

    private keepSelectedLines(list: Entity, previous: readonly ConsoleListLine[], lines: readonly ConsoleListLine[]): void {
        const selection = this.entityManager.getComponent<UiListSelection>(list, UiListSelection)!;
        const cursor = remappedLineIndices(previous, lines, [selection.cursor])[0] ?? NO_ROW_INDEX;
        if (selection.selected.length > 0) selectListRows(this.world, list, remappedLineIndices(previous, lines, selection.selected));
        if (selection.cursor !== cursor) selection.cursor = cursor;
    }
}
