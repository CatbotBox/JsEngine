import {join, resolve} from "path";
import {isUnfinishedSave} from "../../editor/desktop/savedFiles";
import {isBlueprintFile} from "../../engine/blueprints/blueprintFile";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {compareText} from "../generate/projectSources";
import type {ProjectSources} from "../generate/projectSources";
import {hasProjectManifest} from "../project";
import {documentPathsUnder} from "../projectDocuments";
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

function stampsUnder(directory: string, fileSystem: ToolchainFileSystem): string[] {
    return fileSystem.entriesOf(directory).flatMap(entry => {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) return UNSTAMPED_FOLDERS.has(entry.name) || hasProjectManifest(path, fileSystem) ? [] : stampsUnder(path, fileSystem);
        return isUnfinishedSave(entry.name) ? [] : [`${path}${STAMP_SEPARATOR}${fileSystem.stampOf(path) ?? MISSING_FILE_STAMP}`];
    });
}

export function projectFilesStamp(projectFolder: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string {
    return stampsUnder(projectFolder, fileSystem).sort(compareText).join(STAMP_SEPARATOR);
}

export function blueprintReportCatalog(sources: ProjectSources, path: string): BlueprintCatalog {
    const unreadable: string[] = [];
    const graphs = documentPathsUnder(sources.folder, isBlueprintFile, sources.fileSystem).flatMap(graphPath => readBlueprintGraph(sources, graphPath, unreadable));
    return projectBlueprintCatalogImportedInto(blueprintGeneratedFile(path), sources, graphs);
}

export class BlueprintCatalogCache {
    private readonly byFolder = new Map<string, StampedCatalog>();

    public constructor(private readonly fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM) {
    }

    public catalogOf(projectFolder: string, build: () => BlueprintCatalog): BlueprintCatalog {
        const folder = resolve(projectFolder);
        const stamp = projectFilesStamp(folder, this.fileSystem);
        const cached = this.byFolder.get(folder);
        if (cached !== undefined && cached.stamp === stamp) return cached.catalog;
        const catalog = build();
        this.byFolder.set(folder, {stamp, catalog});
        return catalog;
    }
}
