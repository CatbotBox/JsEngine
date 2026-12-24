import {readdirSync, statSync} from "fs";
import {join, resolve} from "path";
import {isUnfinishedSave} from "../../editor/desktop/savedFiles";
import {isBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {compareText} from "../generate/projectSources";
import type {ProjectSources} from "../generate/projectSources";
import {documentPathsUnder} from "../projectDocuments";
import {hasProjectManifest} from "../project";
import {GENERATED_FOLDER} from "../projectLayout";
import type {BlueprintCatalog} from "./blueprintCatalog";
import {blueprintGeneratedFile, readBlueprintGraph} from "./blueprintsGenerator";
import {projectBlueprintCatalogImportedInto} from "./projectBlueprintCatalog";

interface StampedCatalog {
    readonly stamp: string;
    readonly catalog: BlueprintCatalog;
}

const UNSTAMPED_FOLDERS: ReadonlySet<string> = new Set([".git", ".jsengine", "node_modules", GENERATED_FOLDER]);
const STAMP_SEPARATOR = "\u0000";
const MISSING_FILE_STAMP = "missing";

function fileStamp(path: string): string {
    const info = statSync(path, {throwIfNoEntry: false});
    return info === undefined ? MISSING_FILE_STAMP : `${info.size}${STAMP_SEPARATOR}${info.mtimeMs}`;
}

function stampsUnder(directory: string): string[] {
    return readdirSync(directory, {withFileTypes: true}).flatMap(entry => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) return UNSTAMPED_FOLDERS.has(entry.name) || hasProjectManifest(path) ? [] : stampsUnder(path);
        return isUnfinishedSave(entry.name) ? [] : [`${path}${STAMP_SEPARATOR}${fileStamp(path)}`];
    });
}

export function projectFilesStamp(projectFolder: string): string {
    return stampsUnder(projectFolder).sort(compareText).join(STAMP_SEPARATOR);
}

export function blueprintReportCatalog(sources: ProjectSources, path: string): BlueprintCatalog {
    const unreadable: string[] = [];
    const graphs = documentPathsUnder(sources.folder, isBlueprintFile).flatMap(graphPath => readBlueprintGraph(sources.folder, graphPath, unreadable));
    return projectBlueprintCatalogImportedInto(blueprintGeneratedFile(path), sources, graphs);
}

export class BlueprintCatalogCache {
    private readonly byFolder = new Map<string, StampedCatalog>();

    public catalogOf(projectFolder: string, build: () => BlueprintCatalog): BlueprintCatalog {
        const folder = resolve(projectFolder);
        const stamp = projectFilesStamp(folder);
        const cached = this.byFolder.get(folder);
        if (cached !== undefined && cached.stamp === stamp) return cached.catalog;
        const catalog = build();
        this.byFolder.set(folder, {stamp, catalog});
        return catalog;
    }
}
