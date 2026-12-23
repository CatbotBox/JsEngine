import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {errorText} from "../../engine/debugging/errorText";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {CurrentProjectFiles} from "./currentProjectFiles";
import {curveFileKeys} from "./curveEditing";
import {normalizeProjectPath} from "./projectFiles";

export interface CurveFileReading {
    readonly keys: readonly EaseCurveKey[] | undefined;
    readonly problem: string | undefined;
}

const LOADING: CurveFileReading = {keys: undefined, problem: undefined};

async function readCurveFile(files: ProjectFileSystem, path: string): Promise<CurveFileReading> {
    try {
        return {keys: curveFileKeys(await files.readText(path), path), problem: undefined};
    } catch (error) {
        return {keys: undefined, problem: errorText(error)};
    }
}

export class CurveFiles {
    private readonly readings = new Map<string, CurveFileReading>();
    private readonly latestReads = new Map<string, Promise<CurveFileReading>>();
    private readonly files: CurrentProjectFiles;

    public constructor(filesOf: () => ProjectFileSystem) {
        this.files = new CurrentProjectFiles(filesOf, {replaced: () => this.forget(), changed: paths => this.reread(paths)});
    }

    public reading(path: string): CurveFileReading {
        const files = this.files.current(), normalized = normalizeProjectPath(path);
        const known = this.readings.get(normalized);
        if (known !== undefined) return known;
        this.readings.set(normalized, LOADING);
        this.read(files, normalized);
        return LOADING;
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
        const read = readCurveFile(files, path);
        this.latestReads.set(path, read);
        void read.then(reading => {
            if (this.latestReads.get(path) !== read) return;
            this.latestReads.delete(path);
            this.readings.set(path, reading);
        });
    }
}
