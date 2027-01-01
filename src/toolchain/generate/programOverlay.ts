import {resolve} from "path";
import * as ts from "typescript";

const BACKSLASHES = /\\/g;
const DIRECTORY_SEPARATOR = "/";
const KEY_SEPARATOR = "\n";

export class ProgramOverlay {
    private readonly texts = new Map<string, string>();

    public constructor(private readonly isCaseSensitive: boolean) {
    }

    public get signature(): string {
        return [...this.texts.keys()].sort().join(KEY_SEPARATOR);
    }

    public add(path: string, text: string): void {
        this.texts.set(this.keyOf(path), text);
    }

    public addAll(other: ProgramOverlay): void {
        for (const [key, text] of other.texts) this.texts.set(key, text);
    }

    public textOf(path: string): string | undefined {
        return this.texts.size === 0 ? undefined : this.texts.get(this.keyOf(path));
    }

    public holdsDirectory(path: string): boolean {
        if (this.texts.size === 0) return false;
        const directory = this.keyOf(path) + DIRECTORY_SEPARATOR;
        return [...this.texts.keys()].some(key => key.startsWith(directory));
    }

    private keyOf(path: string): string {
        const key = resolve(path).replace(BACKSLASHES, DIRECTORY_SEPARATOR);
        return this.isCaseSensitive ? key : key.toLowerCase();
    }
}

export function overlaidCompilerHost(host: ts.CompilerHost, overlay: ProgramOverlay): ts.CompilerHost {
    return {
        ...host,
        fileExists: path => overlay.textOf(path) !== undefined || host.fileExists(path),
        directoryExists: path => overlay.holdsDirectory(path) || (host.directoryExists?.(path) ?? true),
        readFile: path => overlay.textOf(path) ?? host.readFile(path),
        getSourceFile: (fileName, creation, onError, shouldCreateNewSourceFile) => {
            const text = overlay.textOf(fileName);
            return text === undefined ? host.getSourceFile(fileName, creation, onError, shouldCreateNewSourceFile) : ts.createSourceFile(fileName, text, creation);
        },
    };
}
