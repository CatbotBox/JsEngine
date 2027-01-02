import {CliError, EXIT_FAILURE} from "../cliArguments";
import {clippedText, limitedLines} from "./textLimits";

const ERROR_PREFIX = "jsengine: ";
const DETAIL_INDENT = "  ";
const LINE_BREAK = /\r?\n/;
const STACK_FRAME = /^\s*at .*[/\\][^/\\]+:\d+/;
const TOOLCHAIN_FRAME = /[/\\]src[/\\](toolchain|engine|editor|hosts|backends)[/\\]/;
const STACK_VARIABLE = "JSENGINE_STACK";
const MAX_MESSAGE_CHARACTERS = 1500;
const MAX_DETAIL_CHARACTERS = 500;
const MAX_DETAILS = 20;
const MAX_ENGINE_FRAMES = 3;
const FIRST = 0;
const ONE_FRAME = 1;
const MORE_DETAILS_HINT = "fix these first and run it again";
const STACK_HINT = `${STACK_VARIABLE}=1 shows the whole stack`;

function shortPaths(text: string): string {
    return text.replaceAll(process.cwd() + "/", "").replaceAll(process.cwd() + "\\", "");
}

function framesOf(stack: string): string[] {
    const frames = stack.split(LINE_BREAK).filter(line => STACK_FRAME.test(line));
    const projectFrame = frames.find(frame => !TOOLCHAIN_FRAME.test(frame));
    return (projectFrame === undefined ? frames.slice(FIRST, MAX_ENGINE_FRAMES) : [projectFrame]).map(frame => frame.trim());
}

function unexpectedErrorLines(error: unknown): string[] {
    if (!(error instanceof Error)) return [String(error)];
    if (process.env[STACK_VARIABLE] !== undefined) return [error.stack ?? error.message];
    const frames = framesOf(error.stack ?? "");
    return [clippedText(error.message, MAX_MESSAGE_CHARACTERS), ...frames, ...(frames.length < ONE_FRAME ? [] : [STACK_HINT])];
}

export function errorLines(error: unknown): string[] {
    const [message, ...details] = error instanceof CliError
        ? [clippedText(error.message, MAX_MESSAGE_CHARACTERS), ...limitedLines(error.details, MAX_DETAILS, MORE_DETAILS_HINT).map(detail => clippedText(detail, MAX_DETAIL_CHARACTERS))]
        : unexpectedErrorLines(error);
    return [ERROR_PREFIX + message, ...details.map(detail => DETAIL_INDENT + detail)].map(shortPaths);
}

export function printError(error: unknown): number {
    for (const line of errorLines(error)) console.error(line);
    return error instanceof CliError ? error.exitCode : EXIT_FAILURE;
}
