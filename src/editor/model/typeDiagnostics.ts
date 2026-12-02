import type {EditorConsoleLevel} from "../editorProtocol";
import type {WorkspaceStatus, WorkspaceTopic} from "./editorWorkspace";

export interface DiagnosticsWorkspace {
    status: WorkspaceStatus;

    log(level: EditorConsoleLevel, text: string): void;

    emit(topic: WorkspaceTopic): void;
}

export const TYPE_DIAGNOSTICS_TITLE = "The game code has type errors";

const CLEARED_STATUS: WorkspaceStatus = {level: "info", text: ""};
const LINE_SEPARATOR = "\n";

export function typeDiagnosticsStatusText(lines: readonly string[]): string {
    return `${TYPE_DIAGNOSTICS_TITLE} (${lines.length}, the game still runs): ${lines[0]}`;
}

export class TypeDiagnosticsReporter {
    private shown = "";

    public report(workspace: DiagnosticsWorkspace, lines: readonly string[]): void {
        const key = lines.join(LINE_SEPARATOR);
        if (key === this.shown) return;
        this.shown = key;
        for (const line of lines) workspace.log("error", line);
        if (lines.length > 0) workspace.status = {level: "error", text: typeDiagnosticsStatusText(lines)};
        else if (workspace.status.text.startsWith(TYPE_DIAGNOSTICS_TITLE)) workspace.status = CLEARED_STATUS;
        else return;
        workspace.emit("status");
    }
}
