import {projectFileVersionOf} from "../project/projectFileVersions";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {isAncestorFolder, normalizeProjectPath} from "./projectFiles";
import {renamedUnder} from "./sceneTabs";

export interface VersionedText {
    readonly text: string;
    readonly version: ProjectFileVersion;
}

export async function readVersionedText(files: Pick<ProjectFileSystem, "read">, path: string): Promise<VersionedText> {
    const bytes = await files.read(path);
    return {text: new TextDecoder("utf-8", {ignoreBOM: true}).decode(bytes), version: await projectFileVersionOf(bytes)};
}

export class LoadedFileVersions {
    private readonly byPath = new Map<string, ProjectFileVersion>();

    public of(path: string): ProjectFileVersion | undefined {
        return this.byPath.get(normalizeProjectPath(path));
    }

    public remember(path: string, version: ProjectFileVersion): void {
        this.byPath.set(normalizeProjectPath(path), version);
    }

    public forget(path: string): void {
        const removed = normalizeProjectPath(path);
        for (const known of [...this.byPath.keys()]) if (isAncestorFolder(removed, known)) this.byPath.delete(known);
    }

    public moved(from: string, to: string): void {
        for (const [known, version] of [...this.byPath]) {
            const renamed = renamedUnder(known, from, to);
            if (renamed === undefined) continue;
            this.byPath.delete(known);
            this.byPath.set(renamed, version);
        }
    }
}
