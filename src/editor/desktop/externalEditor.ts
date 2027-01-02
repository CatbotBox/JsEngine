import {spawn} from "child_process";
import {errorText} from "../../engine/debugging/errorText";

export interface ExternalOpenCommand {
    readonly command: string;
    readonly args: readonly string[];
}

const EDITOR_ENVIRONMENT_VARIABLES: readonly string[] = ["JSENGINE_EDITOR", "VISUAL", "EDITOR"];
const DEFAULT_OPENER_BY_PLATFORM: Readonly<Partial<Record<NodeJS.Platform, string>>> = {win32: "explorer.exe", darwin: "open"};
const FALLBACK_OPENER = "xdg-open";
const EARLY_END_MS = 3_000;
const SUCCESS = 0;
const COMMAND_QUOTES = "\"'";
const COMMAND_WHITESPACE = /\s/;

export function splitCommandLine(text: string): string[] {
    const tokens: string[] = [];
    let token = "";
    let quote: string | undefined;
    let started = false;
    for (const character of text) {
        if (quote !== undefined) {
            if (character === quote) quote = undefined;
            else token += character;
        } else if (COMMAND_QUOTES.includes(character)) {
            quote = character;
            started = true;
        } else if (COMMAND_WHITESPACE.test(character)) {
            if (started) tokens.push(token);
            token = "";
            started = false;
        } else {
            token += character;
            started = true;
        }
    }
    if (started) tokens.push(token);
    return tokens;
}

export function externalOpenCommand(absolutePath: string, environment: Readonly<Record<string, string | undefined>>, platform: NodeJS.Platform): ExternalOpenCommand {
    for (const name of EDITOR_ENVIRONMENT_VARIABLES) {
        const [command, ...args] = splitCommandLine(environment[name] ?? "");
        if (command !== undefined && command.length > 0) return {command, args: [...args, absolutePath]};
    }
    return {command: DEFAULT_OPENER_BY_PLATFORM[platform] ?? FALLBACK_OPENER, args: [absolutePath]};
}

export function startExternalEditor({command, args}: ExternalOpenCommand): Promise<void> {
    return new Promise((resolveOpen, rejectOpen) => {
        const fail = (problem: string): void => rejectOpen(new Error(`could not start ${command} (set JSENGINE_EDITOR to your editor's executable): ${problem}`));
        const child = spawn(command, args, {detached: true, stdio: "ignore"});
        child.once("error", error => fail(errorText(error)));
        child.once("spawn", () => {
            child.unref();
            const opened = setTimeout(resolveOpen, EARLY_END_MS);
            child.once("exit", code => {
                clearTimeout(opened);
                if (code === SUCCESS || command === DEFAULT_OPENER_BY_PLATFORM.win32) resolveOpen();
                else fail(code === null ? "it was stopped" : `it ended with exit code ${code}`);
            });
        });
    });
}

export function openWithExternalEditor(absolutePath: string): Promise<void> {
    return startExternalEditor(externalOpenCommand(absolutePath, process.env, process.platform));
}
