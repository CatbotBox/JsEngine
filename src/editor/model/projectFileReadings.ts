import type {ProjectFileSystem} from "../project/projectFileSystem";
import {CurrentProjectFiles} from "./currentProjectFiles";
import {normalizeProjectPath} from "./projectFiles";

export type ProjectFileReader<T> = (files: ProjectFileSystem, path: string) => Promise<T>;

export class ProjectFileReadings<T> {
    private readonly readings = new Map<string, T>();
    private readonly latestReads = new Map<string, Promise<T>>();
    private readonly files: CurrentProjectFiles;

    public constructor(filesOf: () => ProjectFileSystem, private readonly readFile: ProjectFileReader<T>, private readonly loading: T) {
        this.files = new CurrentProjectFiles(filesOf, {replaced: () => this.forget(), changed: paths => this.reread(paths)});
    }

    public reading(path: string): T {
        const files = this.files.current(), normalized = normalizeProjectPath(path);
        const known = this.readings.get(normalized);
        if (known !== undefined) return known;
        this.readings.set(normalized, this.loading);
        this.read(files, normalized);
        return this.loading;
    }

    public dispose(): void {
        this.files.dispose();
        this.forget();
    }

    private forget(): void {
        this.readings.clear();
        this.latestReads.clear();
    }

    private reread(paths: readonly string[]): void {
        const files = this.files.current();
        for (const path of paths.map(normalizeProjectPath)) if (this.readings.has(path)) this.read(files, path);
    }

    private read(files: ProjectFileSystem, path: string): void {
        const read = this.readFile(files, path);
        this.latestReads.set(path, read);
        void read.then(reading => {
            if (this.latestReads.get(path) !== read) return;
            this.latestReads.delete(path);
            this.readings.set(path, reading);
        });
    }
}
