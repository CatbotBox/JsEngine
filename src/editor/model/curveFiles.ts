import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import {errorText} from "../../engine/debugging/errorText";
import type {ProjectFileSystem} from "../project/projectFileSystem";
import {curveFileKeys} from "./curveEditing";
import {ProjectFileReadings} from "./projectFileReadings";

export interface CurveFileReading {
    readonly keys: readonly EaseCurveKey[] | undefined;
    readonly problem: string | undefined;
}

export type CurveFiles = ProjectFileReadings<CurveFileReading>;

const LOADING: CurveFileReading = {keys: undefined, problem: undefined};

async function readCurveFile(files: ProjectFileSystem, path: string): Promise<CurveFileReading> {
    try {
        return {keys: curveFileKeys(await files.readText(path), path), problem: undefined};
    } catch (error) {
        return {keys: undefined, problem: errorText(error)};
    }
}

export function createCurveFiles(filesOf: () => ProjectFileSystem): CurveFiles {
    return new ProjectFileReadings(filesOf, readCurveFile, LOADING);
}
