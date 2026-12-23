import type {EditorConsoleLevel} from "../editorProtocol";
import type {EditorNoticeLevel} from "./editorSession";
import {typeDiagnosticsStatusText} from "./typeDiagnostics";

export interface GameCodeBuild {
    readonly warnings: readonly string[];
    readonly typeDiagnostics?: readonly string[];
}

export interface GameCodeReportOutput {
    log(level: EditorConsoleLevel, text: string): void;

    toast(level: EditorNoticeLevel, text: string): void;

    notice(level: EditorNoticeLevel, text: string): void;
}

export const BUILD_WARNINGS_TITLE = "The game code built with warnings:";
export const TYPE_ERRORS_FIXED = "The game code has no type errors left";

const LINE_BREAK = "\n";
const NOTHING_REPORTED = "";
const NO_LINES: readonly string[] = [];

export class GameCodeReport {
    private _warnings = NOTHING_REPORTED;
    private _typeErrors = NOTHING_REPORTED;

    public constructor(private readonly _output: GameCodeReportOutput) {
    }

    public built(build: GameCodeBuild): void {
        this.showWarnings(build.warnings.join(LINE_BREAK));
        this.showTypeErrors(build.typeDiagnostics ?? NO_LINES);
    }

    public forget(): void {
        this._warnings = this._typeErrors = NOTHING_REPORTED;
    }

    private showWarnings(warnings: string): void {
        if (warnings === this._warnings) return;
        this._warnings = warnings;
        if (warnings !== NOTHING_REPORTED) this._output.notice("warn", `${BUILD_WARNINGS_TITLE}${LINE_BREAK}${warnings}`);
    }

    private showTypeErrors(lines: readonly string[]): void {
        const typeErrors = lines.join(LINE_BREAK);
        if (typeErrors === this._typeErrors) return;
        this._typeErrors = typeErrors;
        for (const line of lines) this._output.log("error", line);
        if (lines.length > 0) this._output.toast("error", typeDiagnosticsStatusText(lines));
        else this._output.toast("info", TYPE_ERRORS_FIXED);
    }
}
