import {join} from "path";
import {PROJECT_QUERY_PARAMETER} from "../../editor/project/projectServerApi";
import {runWithInheritedStdio} from "./inheritedProcess";

export const TERMINAL_EDITOR_MAIN = join(__dirname, "terminalEditorMain.ts");
export const TERMINAL_EDITOR_NEEDS_BUN = "the terminal editor runs under bun only: it runs the project as a web worker bundle, which node's worker_threads cannot load, and builds it with bun; drop --node";

const PROJECT_FLAG = `--${PROJECT_QUERY_PARAMETER}`;
const START_FIX = "check that bun can start";

export function terminalEditorCommand(editedProjectPathOrNone: string | undefined): string[] {
    const projectArguments = editedProjectPathOrNone === undefined ? [] : [PROJECT_FLAG, editedProjectPathOrNone];
    return [process.execPath, TERMINAL_EDITOR_MAIN, ...projectArguments];
}

export async function launchTerminalEditor(editedProjectPathOrNone: string | undefined): Promise<number> {
    return await runWithInheritedStdio(terminalEditorCommand(editedProjectPathOrNone), START_FIX);
}
