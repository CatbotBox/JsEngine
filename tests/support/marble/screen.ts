import type {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {TerminalScreen} from "../terminalScreen";

export interface TerminalSize {
    readonly columns: number;
    readonly rows: number;
}

export class MarbleScreen {
    private readonly screen: TerminalScreen;

    public constructor(private readonly terminal: MemoryTerminal, size: TerminalSize) {
        this.screen = new TerminalScreen(size.columns, size.rows);
    }

    public text(): string {
        this.screen.write(this.terminal.text());
        this.terminal.clear();
        return this.screen.text();
    }
}
