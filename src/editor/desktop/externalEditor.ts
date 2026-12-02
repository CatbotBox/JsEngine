import {spawn} from "child_process";

export interface ExternalOpenCommand {
    readonly command: string;
    readonly args: readonly string[];
}

const EDITOR_ENVIRONMENT_VARIABLES: readonly string[] = ["JSENGINE_EDITOR", "VISUAL", "EDITOR"];
const DEFAULT_OPENER_BY_PLATFORM: Readonly<Partial<Record<NodeJS.Platform, string>>> = {win32: "explorer.exe", darwin: "open"};
const FALLBACK_OPENER = "xdg-open";
const COMMAND_QUOTES = "\"'";
const COMMAND_WHITESPACE = /\s/;

function describeError(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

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

export function openWithExternalEditor(absolutePath: string): Promise<void> {
    const {command, args} = externalOpenCommand(absolutePath, process.env, process.platform);
    return new Promise((resolveOpen, rejectOpen) => {
        const child = spawn(command, args, {detached: true, stdio: "ignore"});
        child.once("error", error => rejectOpen(new Error(`could not start ${command} (set JSENGINE_EDITOR to your editor's executable): ${describeError(error)}`)));
        child.once("spawn", () => {
            child.unref();
            resolveOpen();
        });
    });
}
