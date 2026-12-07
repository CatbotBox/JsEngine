import {existsSync, readFileSync} from "fs";
import {dirname, join, relative, resolve} from "path";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {parseSceneDocument} from "../../engine/scene";
import type {SceneDocument} from "../../engine/scene";
import {parseDataAssetDocumentWithSchema} from "../../engine/scene/dataAssetSchemaDocument";
import type {TypedDataAssetDocument} from "../../engine/scene/dataAssetSchemaDocument";
import {CliError, usageError} from "../cliArguments";
import {isInside} from "../generate/projectSources";
import {displayPath, hasProjectManifest, projectFolderOf} from "../project";
import {documentPathsUnder} from "../projectDocuments";
import {slashed} from "../repoPaths";
import {closeMatchHint} from "./closeMatchHint";

export interface ProjectFile {
    readonly folder: string;
    readonly path: string;
    readonly projectPath: string;
}

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
}

function enclosingProjectFolderOrNone(path: string): string | undefined {
    let folder = dirname(path);
    while (!hasProjectManifest(folder)) {
        const parent = dirname(folder);
        if (parent === folder) return undefined;
        folder = parent;
    }
    return folder;
}

function enclosingProjectFolder(path: string): string {
    const folder = enclosingProjectFolderOrNone(path);
    if (folder === undefined) throw usageError(`no folder above ${displayPath(path)} holds ${PROJECT_MANIFEST_FILE}; pass --project <folder> naming its JsEngine project`);
    return folder;
}

function existingPathOf(fileArgument: string, projectFolderOrNone: string | undefined): string {
    const fromHere = resolve(fileArgument);
    if (existsSync(fromHere) || projectFolderOrNone === undefined) return fromHere;
    return join(projectFolderOrNone, fileArgument);
}

function missingFileHint(path: string, folderOrNone: string | undefined, suffix: string): string {
    if (folderOrNone === undefined) return "";
    const lowerSuffix = suffix.toLowerCase();
    const candidates = documentPathsUnder(folderOrNone, name => name.toLowerCase().endsWith(lowerSuffix)).map(candidate => displayPath(join(folderOrNone, candidate)));
    return closeMatchHint(displayPath(path), candidates);
}

export function projectFileOf(fileArgument: string, projectOption: string | undefined, suffix: string): ProjectFile {
    const projectFolderOrNone = projectOption === undefined ? undefined : projectFolderOf(projectOption);
    const path = existingPathOf(fileArgument, projectFolderOrNone);
    if (!path.toLowerCase().endsWith(suffix.toLowerCase())) throw usageError(`${displayPath(path)} is not a ${suffix} file`);
    if (!existsSync(path)) throw usageError(`${displayPath(path)} does not exist${missingFileHint(path, projectFolderOrNone ?? enclosingProjectFolderOrNone(path), suffix)}`);
    const folder = projectFolderOrNone ?? enclosingProjectFolder(path);
    if (!isInside(folder, path)) throw usageError(`${displayPath(path)} is outside the project ${displayPath(folder)}; give a file inside it`);
    return {folder, path, projectPath: slashed(relative(folder, path))};
}

export function readProjectFileText(file: ProjectFile): string {
    try {
        return readFileSync(file.path, "utf8");
    } catch (error) {
        throw new CliError(`cannot read ${displayPath(file.path)}: ${messageOf(error)}`);
    }
}

export function parsedSceneDocument(file: ProjectFile, text: string): SceneDocument {
    try {
        return parseSceneDocument(text, file.projectPath);
    } catch (error) {
        throw new CliError(messageOf(error));
    }
}

export function parsedDataAssetDocument(file: ProjectFile, text: string): TypedDataAssetDocument {
    try {
        return parseDataAssetDocumentWithSchema(text, file.projectPath);
    } catch (error) {
        throw new CliError(messageOf(error));
    }
}

export function readSceneDocument(file: ProjectFile): SceneDocument {
    return parsedSceneDocument(file, readProjectFileText(file));
}

export function readDataAssetDocument(file: ProjectFile): TypedDataAssetDocument {
    return parsedDataAssetDocument(file, readProjectFileText(file));
}
