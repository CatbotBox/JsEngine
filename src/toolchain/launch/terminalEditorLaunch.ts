import {join} from "path";
import {NESTED_PROJECT_PARAMETER} from "../../editor/model/editorNesting";
import {PROJECT_QUERY_PARAMETER} from "../../editor/project/projectServerApi";
import {runWithInheritedStdio} from "./inheritedProcess";

export const TERMINAL_EDITOR_MAIN = join(__dirname, "terminalEditorMain.ts");
export const TERMINAL_EDITOR_NEEDS_BUN = "the terminal editor runs under bun only: it runs the project as a web worker bundle, which node's worker_threads cannot load, and builds it with bun; drop --node";

const PROJECT_FLAG = `--${PROJECT_QUERY_PARAMETER}`;
const NESTED_PROJECT_FLAG = `--${NESTED_PROJECT_PARAMETER}`;
const START_FIX = "check that bun can start";

function flagArguments(flag: string, valueOrNone: string | undefined): string[] {
    return valueOrNone === undefined ? [] : [flag, valueOrNone];
}

export function terminalEditorCommand(editedProjectPathOrNone: string | undefined, nestedProjectPathOrNone?: string): string[] {
    return [process.execPath, TERMINAL_EDITOR_MAIN, ...flagArguments(PROJECT_FLAG, editedProjectPathOrNone), ...flagArguments(NESTED_PROJECT_FLAG, nestedProjectPathOrNone)];
}

export async function launchTerminalEditor(editedProjectPathOrNone: string | undefined, nestedProjectPathOrNone?: string): Promise<number> {
    return await runWithInheritedStdio(terminalEditorCommand(editedProjectPathOrNone, nestedProjectPathOrNone), START_FIX);
}
