import {basename, join, relative} from "path";
import type {BlueprintReportRequest, BlueprintReportResponse} from "../../editor/project/blueprintReportApi";
import type {GameTarget} from "../../editor/project/editorSettings";
import type {GenerateProjectReport} from "../../editor/project/projectServerApi";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {errorText} from "../../engine/debugging/errorText";
import {blueprintReportOf} from "../blueprints/blueprintReport";
import {BlueprintCatalogCache, blueprintReportCatalog} from "../blueprints/blueprintReportCatalog";
import {BLUEPRINTS_GENERATOR} from "../blueprints/blueprintsGenerator";
import {CliError} from "../cliArguments";
import type {MemoryFileSystem} from "../files/memoryFileSystem";
import type {GeneratedFiles} from "../generate/generatedFiles";
import {IncrementalGenerator} from "../generate/incrementalGenerator";
import {ProjectTypeChecks} from "../generate/projectTypeDiagnostics";
import {displayPath, readProjectManifest} from "../project";
import {documentPathsUnder, isSceneOrPrefab} from "../projectDocuments";
import {editorWorkerMainFile, projectSlug} from "../projectLayout";
import {slashed} from "../repoPaths";
import {editorWorkerDefines} from "../targets";
import {browserEntryPoints} from "./browserEntryPoints";
import {engineAt} from "./linkedEngine";
import type {LinkedEngine} from "./linkedEngine";
import {EXPORTED_PROJECTS_FOLDER, PROJECTS_WITHOUT_CODE_FOLDER} from "./memoryProjectsFolder";
import {ModuleLinker} from "./moduleLinker";
import {requireNoHostedProjects, WebsiteExport} from "./websiteExport";
import type {WebsiteExportOptions} from "./websiteExport";

export type InPageBuild =
    | {readonly ok: true; readonly code: string; readonly warnings: readonly string[]; readonly typeDiagnostics: readonly string[]}
    | {readonly ok: false; readonly errors: readonly string[]};

export const TERMINAL_TARGET_UNAVAILABLE = "The terminal cannot be simulated in a browser. Choose a Web target in the toolbar.";
export const EDITOR_EXTENSIONS_UNAVAILABLE = "The editor extensions of this project are left out: they do not run in the editor on a website.";

const TERMINAL_TARGET = "terminal";
const PATH_SEPARATOR = "/";

function errorLines(error: unknown): readonly string[] {
    return error instanceof CliError && error.details.length > 0 ? [error.message, ...error.details] : [errorText(error)];
}

export function websiteErrorLines(error: unknown, projectFolder: string): readonly string[] {
    const exported = join(EXPORTED_PROJECTS_FOLDER, basename(projectFolder));
    return errorLines(error).map(line => [displayPath(exported), exported].reduce((text, folder) => text.replaceAll(folder + PATH_SEPARATOR, ""), line));
}

export class InPageToolchain {
    private readonly generator: IncrementalGenerator;
    private readonly typeChecks = new ProjectTypeChecks();
    private readonly linker: ModuleLinker;
    private readonly blueprintCatalogs: BlueprintCatalogCache;
    private readonly engine: LinkedEngine;

    public constructor(private readonly fileSystem: MemoryFileSystem, engineUrl: string) {
        this.engine = engineAt(engineUrl, browserEntryPoints());
        this.generator = new IncrementalGenerator(fileSystem);
        this.linker = new ModuleLinker(fileSystem);
        this.blueprintCatalogs = new BlueprintCatalogCache(fileSystem);
    }

    public build(projectFolder: string, {target, backend}: GameTarget): InPageBuild {
        if (target === TERMINAL_TARGET) return {ok: false, errors: [TERMINAL_TARGET_UNAVAILABLE]};
        try {
            const {warnings, typeDiagnostics = []} = this.generator.writeGeneratedFiles([projectFolder], this.typeChecks.diagnosticsOf)[0];
            const linked = this.linker.link({
                projectFolder,
                entry: join(projectFolder, editorWorkerMainFile(backend)),
                engine: this.engine,
                constants: editorWorkerDefines(target),
            });
            if (!linked.ok) return linked;
            const hasExtensions = readProjectManifest(projectFolder, this.fileSystem).editorExtensions !== undefined;
            return {ok: true, code: linked.code, warnings: hasExtensions ? [...warnings, EDITOR_EXTENSIONS_UNAVAILABLE] : warnings, typeDiagnostics};
        } catch (error) {
            return {ok: false, errors: errorLines(error)};
        }
    }

    public buildWithoutCode(projectFolder: string, gameTarget: GameTarget): InPageBuild {
        const shown = join(PROJECTS_WITHOUT_CODE_FOLDER, basename(projectFolder)), {fileSystem} = this;
        try {
            if (fileSystem.exists(shown)) fileSystem.remove(shown);
            const {name, startScene} = readProjectManifest(projectFolder, fileSystem);
            fileSystem.writeText(join(shown, PROJECT_MANIFEST_FILE), JSON.stringify({name, startScene}));
            for (const path of documentPathsUnder(projectFolder, isSceneOrPrefab, fileSystem)) fileSystem.writeText(join(shown, path), fileSystem.readText(join(projectFolder, path)));
            return this.build(shown, gameTarget);
        } catch (error) {
            return {ok: false, errors: errorLines(error)};
        }
    }

    public websiteOf(projectFolder: string, options: Omit<WebsiteExportOptions, "fileSystem">): WebsiteExport {
        const {fileSystem} = this, folder = join(EXPORTED_PROJECTS_FOLDER, basename(projectFolder));
        requireNoHostedProjects(readProjectManifest(projectFolder, fileSystem));
        if (fileSystem.exists(folder)) fileSystem.remove(folder);
        for (const path of documentPathsUnder(projectFolder, () => true, fileSystem)) {
            const place = join(projectFolder, path);
            fileSystem.write(join(folder, path), fileSystem.readBytes(place), fileSystem.writtenAtMs(place));
        }
        this.generator.writeGeneratedFiles([folder]);
        return new WebsiteExport({folder, slug: projectSlug(folder)}, {...options, fileSystem});
    }

    public generate(projectFolder: string): GenerateProjectReport {
        let generated: GeneratedFiles;
        try {
            [generated] = this.generator.writeGeneratedFiles([projectFolder]);
        } catch (error) {
            return {ok: false, errors: errorLines(error)};
        }
        const paths = (written: boolean) => generated.files.filter(file => (file.state !== "upToDate") === written).map(file => slashed(relative(projectFolder, file.path)));
        return {ok: true, written: paths(true), unchanged: paths(false), warnings: generated.warnings};
    }

    public blueprintReport(projectFolder: string, {path, text, paletteKey}: BlueprintReportRequest): BlueprintReportResponse {
        const catalog = this.blueprintCatalogs.catalogOf(projectFolder, () => blueprintReportCatalog(this.generator.sourcesBefore(BLUEPRINTS_GENERATOR, projectFolder), path));
        return blueprintReportOf(text, path, catalog, paletteKey);
    }
}
