import type {EditorConsoleLevel} from "../editorProtocol";
import {allConsoleLevels, consoleRows, countMatchingSearch} from "./consoleLog";
import type {ConsoleEntry, ConsoleLevelCounts, ConsoleLog, ConsoleRow} from "./consoleLog";

export const CONSOLE_LEVEL_LABELS: Readonly<Record<EditorConsoleLevel, string>> = {log: "Log", info: "Info", warn: "Warnings", error: "Errors", debug: "Debug"};
export const COLLAPSED_STACK_MARKER = "▸";
export const EXPANDED_STACK_MARKER = "▾";

const NO_SEARCH = "";

export function followsNewestEntry(scrollOffset: number, contentLength: number, viewportLength: number, slack: number): boolean {
    return contentLength - scrollOffset - viewportLength <= slack;
}

export class ConsoleViewState {
    private readonly shownLevels = allConsoleLevels();
    private readonly expandedKeys = new Set<string>();
    private searchText = NO_SEARCH;
    private collapsedRows = false;
    private filterChangeCount = 0;
    private expansionChangeCount = 0;

    public get search(): string {
        return this.searchText;
    }

    public get collapsed(): boolean {
        return this.collapsedRows;
    }

    public get filterChanges(): number {
        return this.filterChangeCount;
    }

    public get expansionChanges(): number {
        return this.expansionChangeCount;
    }

    public shows(level: EditorConsoleLevel): boolean {
        return this.shownLevels.has(level);
    }

    public toggleLevel(level: EditorConsoleLevel): void {
        if (this.shownLevels.has(level)) this.shownLevels.delete(level);
        else this.shownLevels.add(level);
        this.filterChangeCount++;
    }

    public setSearch(search: string): boolean {
        if (search === this.searchText) return false;
        this.searchText = search;
        this.filterChangeCount++;
        return true;
    }

    public toggleCollapsed(): void {
        this.collapsedRows = !this.collapsedRows;
        this.filterChangeCount++;
    }

    public rows(entries: readonly ConsoleEntry[]): ConsoleRow[] {
        return consoleRows(entries, {levels: this.shownLevels, search: this.searchText}, this.collapsedRows);
    }

    public counts(log: ConsoleLog): ConsoleLevelCounts {
        return this.searchText.length === 0 ? log.levelCounts : countMatchingSearch(log.entries, this.searchText);
    }

    public isExpanded(key: string): boolean {
        return this.expandedKeys.has(key);
    }

    public toggleExpanded(key: string): void {
        if (this.expandedKeys.has(key)) this.expandedKeys.delete(key);
        else this.expandedKeys.add(key);
        this.expansionChangeCount++;
    }

    public forgetExpandedExcept(shownKeys: ReadonlySet<string>): void {
        for (const key of this.expandedKeys) {
            if (!shownKeys.has(key)) this.expandedKeys.delete(key);
        }
    }
}
