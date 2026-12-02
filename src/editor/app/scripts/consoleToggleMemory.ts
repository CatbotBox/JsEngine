import {EDITOR_CONSOLE_LEVELS} from "../../editorProtocol";
import type {EditorConsoleLevel} from "../../editorProtocol";
import {CONSOLE_TOGGLES_STORAGE_KEY, consoleTogglesOf, consoleTogglesText, parseConsoleToggles} from "../../model/consoleToggles";
import type {ConsoleToggles} from "../../model/consoleToggles";
import type {ConsoleViewState} from "../../model/consoleViewState";
import type {EditorStorage} from "../../model/editorStorage";

export function consoleLevelNamed(level: string): EditorConsoleLevel {
    const found = EDITOR_CONSOLE_LEVELS.find(known => known === level);
    if (found === undefined) throw new Error(`EditorAppConsoleLevelToggle names "${level}", which is not one of the console levels ${EDITOR_CONSOLE_LEVELS.join(", ")}`);
    return found;
}

export class ConsoleToggleMemory {
    private _savedText: string | null = null;
    private _restored = false;

    public constructor(private readonly _storage: EditorStorage) {
    }

    public get restored(): boolean {
        return this._restored;
    }

    public restore(): ConsoleToggles {
        this._restored = true;
        this._savedText = this._storage.read(CONSOLE_TOGGLES_STORAGE_KEY);
        return parseConsoleToggles(this._savedText);
    }

    public remember(view: ConsoleViewState): void {
        const text = consoleTogglesText(consoleTogglesOf(view));
        if (text === this._savedText) return;
        this._savedText = text;
        this._storage.write(CONSOLE_TOGGLES_STORAGE_KEY, text);
    }
}
