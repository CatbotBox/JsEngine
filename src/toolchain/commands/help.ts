import {EXIT_SUCCESS, usageError} from "../cliArguments";
import {printLine} from "../output/inspectionOutput";
import {closeMatchHint} from "../projectData/closeMatchHint";
import type {CommandResult} from "./command";
import {COMMAND_HELP, COMMAND_NAMES, COMMON_JOBS, isCommandName} from "./helpTexts";

const NAME_COLUMN_GAP = 2;
const LINE_END = "\n";

function commandLines(): string[] {
    const width = Math.max(...COMMAND_NAMES.map(name => name.length)) + NAME_COLUMN_GAP;
    return COMMAND_NAMES.map(name => `  ${name.padEnd(width)}${COMMAND_HELP[name].summary}`);
}

export function overviewText(): string {
    return [
        "jsengine <command> [options]; jsengine help <command> shows one command",
        ...commandLines(),
        COMMON_JOBS,
        "--project <dir> names the project; without it, the current folder is the project.",
    ].join(LINE_END);
}

export async function helpCommand(args: readonly string[]): Promise<CommandResult> {
    const [name] = args;
    if (name === undefined) {
        printLine(overviewText());
        return EXIT_SUCCESS;
    }
    if (!isCommandName(name)) throw usageError(`there is no command "${name}"${closeMatchHint(name, COMMAND_NAMES)}; jsengine help lists them`);
    printLine(COMMAND_HELP[name].text);
    return EXIT_SUCCESS;
}
