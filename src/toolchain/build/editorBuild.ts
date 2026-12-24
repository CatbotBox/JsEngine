import {createHash} from "crypto";
import {mkdirSync, realpathSync, rmSync, writeFileSync} from "fs";
import {dirname, join, resolve} from "path";
import type {BunPlugin} from "bun";
import type {ProjectManifest} from "../../engine/project/projectManifest";
import {EDITOR_EXTENSIONS_BUNDLE_FILE} from "../../editor/project/projectServerApi";
import type {ProjectWorkerBuildReport} from "../../editor/desktop";
import {CliError} from "../cliArguments";
import {generatedFilePaths, PROJECT_GENERATED_FILES, writeGeneratedFiles} from "../generate/generatedFiles";
import type {ProjectGeneration} from "../generate/generatedFiles";
import {DEFAULT_ENTRY_FILE, editorWorkerMainFile, GENERATED_FOLDER} from "../projectLayout";
import {projectFolderOf, readProjectManifest} from "../project";
import {EDITOR_PROJECTS_DIST} from "../repoPaths";
import {editorWorkerDefines} from "../targets";
import type {EditorSimulation} from "../targets";
import {bundleProjectCode} from "./bundleMetafile";
import type {MetafileBuildConfig} from "./bundleMetafile";
import {absoluteBuildPath, buildError, describeBuildErrors, describeExtensionError, projectDisplayPath} from "./editorBuildErrors";
import type {EditorBuildError} from "./editorBuildErrors";
import {ENGINE_IMPORT_CHECK} from "./engineImportCheck";
import {SHARED_EDITOR_MODULES} from "./sharedEditorModules";
import {errorText} from "../../engine/debugging/errorText";

const LINE_BREAK = "\n";
const FOLDER_HASH_HEX_DIGITS = 16;
const NO_DEFINES: Readonly<Record<string, string>> = {};
const GAME_CODE_PLUGINS: readonly BunPlugin[] = [ENGINE_IMPORT_CHECK];
const EDITOR_EXTENSION_PLUGINS: readonly BunPlugin[] = [ENGINE_IMPORT_CHECK, SHARED_EDITOR_MODULES];

export function editorWorkerBundleFile(simulation: EditorSimulation): string {
    return `editor.${simulation.target}-${simulation.backend}.worker.js`;
}

interface BundleResult {
    readonly ok: boolean;
    readonly inputs: readonly string[];
    readonly errors: readonly EditorBuildError[];
}

async function bundle(projectFolder: string, entryModule: string, outFile: string, plugins: readonly BunPlugin[], define: Readonly<Record<string, string>> = NO_DEFINES): Promise<BundleResult> {
    const config: MetafileBuildConfig = {
        entrypoints: [entryModule],
        target: "browser",
        format: "esm",
        sourcemap: "inline",
        metafile: true,
        throw: false,
        define,
        plugins: [...plugins],
    };
    const result = await bundleProjectCode(projectFolder, config);
    if (!result.success) return {ok: false, inputs: [], errors: result.logs.filter(log => log.level === "error").map(buildError)};
    mkdirSync(dirname(outFile), {recursive: true});
    writeFileSync(outFile, await result.outputs[0].text());
    return {ok: true, inputs: Object.keys(result.metafile?.inputs ?? {}).map(absoluteBuildPath), errors: []};
}

async function bundleEditorExtensions(projectFolder: string, entryModule: string, outFile: string): Promise<BundleResult & {readonly warning?: string}> {
    rmSync(outFile, {force: true});
    const built = await bundle(projectFolder, entryModule, outFile, EDITOR_EXTENSION_PLUGINS);
    if (built.ok) return built;
    const module = projectDisplayPath(projectFolder, entryModule);
    const errors = built.errors.map(error => describeExtensionError(projectFolder, error));
    return {...built, warning: `The editor extensions ${module} did not build, so the editor runs without them:${LINE_BREAK}${errors.join(LINE_BREAK)}`};
}

export function projectBuildDirectory(folder: string): string {
    const key = process.platform === "win32" ? resolve(folder).toLowerCase() : resolve(folder);
    const hash = createHash("sha1").update(key).digest("hex").slice(0, FOLDER_HASH_HEX_DIGITS);
    return join(EDITOR_PROJECTS_DIST, hash);
}

export async function buildEditorWorker(projectFolder: string, simulation: EditorSimulation, generate: ProjectGeneration = writeGeneratedFiles): Promise<ProjectWorkerBuildReport> {
    let folder = resolve(projectFolder);
    let manifest: ProjectManifest;
    try {
        manifest = readProjectManifest(folder);
        folder = realpathSync(folder);
    } catch (error) {
        const details = error instanceof CliError ? error.details : [];
        return {ok: false, errors: details.length > 0 ? details : [errorText(error)], generatedFiles: PROJECT_GENERATED_FILES};
    }
    const directory = projectBuildDirectory(folder);
    mkdirSync(directory, {recursive: true});
    const editorMain = join(folder, editorWorkerMainFile(simulation.backend));
    const bundlePath = join(directory, editorWorkerBundleFile(simulation));
    let warnings: readonly string[];
    let typeDiagnostics: {readonly typeDiagnostics?: readonly string[]};
    let generatedFiles: readonly string[];
    try {
        const generated = generate(folder);
        warnings = generated.warnings;
        typeDiagnostics = generated.typeDiagnostics === undefined ? {} : {typeDiagnostics: generated.typeDiagnostics};
        generatedFiles = generatedFilePaths(folder, generated);
    } catch (error) {
        const details = error instanceof CliError ? error.details : [];
        return {ok: false, errors: [`Could not generate the files in ${GENERATED_FOLDER}/: ${errorText(error)}`, ...details], generatedFiles: PROJECT_GENERATED_FILES};
    }
    const worker = await bundle(folder, editorMain, bundlePath, GAME_CODE_PLUGINS, editorWorkerDefines(simulation.target));
    if (!worker.ok) return {ok: false, errors: describeBuildErrors(worker.errors, {folder, entry: manifest.entry ?? DEFAULT_ENTRY_FILE, editorMain}), generatedFiles};
    if (manifest.editorExtensions === undefined) return {ok: true, bundlePath, inputs: worker.inputs, warnings, ...typeDiagnostics, generatedFiles};
    const extensionsPath = join(directory, EDITOR_EXTENSIONS_BUNDLE_FILE);
    const extensions = await bundleEditorExtensions(folder, resolve(folder, manifest.editorExtensions), extensionsPath);
    return {
        ok: true,
        bundlePath,
        ...(extensions.ok ? {editorExtensions: {bundlePath: extensionsPath, inputs: extensions.inputs}} : {}),
        inputs: [...worker.inputs, ...extensions.inputs],
        warnings: extensions.warning === undefined ? warnings : [...warnings, extensions.warning],
        ...typeDiagnostics,
        generatedFiles,
    };
}

export async function editorWorkerReport(projectOption: string | undefined, simulation: EditorSimulation, generate: ProjectGeneration = writeGeneratedFiles): Promise<ProjectWorkerBuildReport> {
    try {
        return await buildEditorWorker(projectFolderOf(projectOption), simulation, generate);
    } catch (error) {
        return {ok: false, errors: [errorText(error)], generatedFiles: []};
    }
}
