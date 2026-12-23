import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";

const NO_MTIME_MS = 0;
const FIXTURE_ROOT_LABEL = "fixture";
const NO_SUBSCRIPTION = (): void => undefined;

export class InspectorTestFiles {
    public readonly rootLabel = FIXTURE_ROOT_LABEL;
    public readonly texts = new Map<string, string>();

    public get fileSystem(): ProjectFileSystem {
        return this as unknown as ProjectFileSystem;
    }

    public list(): Promise<readonly ProjectEntry[]> {
        return Promise.resolve([...this.texts].map(([path, text]): ProjectEntry => ({path, kind: "file", size: text.length, mtimeMs: NO_MTIME_MS})));
    }

    public readText(path: string): Promise<string> {
        const text = this.texts.get(path);
        return text === undefined ? Promise.reject(new Error(`the fixture project has no file ${path}`)) : Promise.resolve(text);
    }

    public async read(path: string): Promise<Uint8Array> {
        return new TextEncoder().encode(await this.readText(path));
    }

    public onChange(): () => void {
        return NO_SUBSCRIPTION;
    }
}
