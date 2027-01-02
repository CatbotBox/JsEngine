import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync} from "fs";
import {dirname, extname, join, posix, relative} from "path";
import {gzipSync} from "zlib";
import {nodePlatform} from "../../hosts/terminal";
import {gzipPartPath} from "../../hosts/server";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {isWebInstallable, targetSettingsOf} from "../../engine/project/projectTargets";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import {EDITOR_MESSAGE_TYPE} from "../../editor/editorProtocol";
import {DEV_RELOAD_DEFINE} from "../../hosts/web/devReload";
import type {FileVersions} from "../../hosts/web/fileVersions";
import {projectAssetManifestPath} from "../../hosts/web/projectAssetManifest";
import type {AssetManifestFile, AssetManifestPack, ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {CliError} from "../cliArguments";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {isInside} from "../generate/projectSources";
import {displayPath, hostedProjectPathsOf, readProjectManifest} from "../project";
import {
    PROJECT_WEB_PAGE_FILE,
    projectSlug,
    WEB_PAGE_BOOTSTRAP_FILE,
    WEB_PROJECT_DIRECTORY,
    webBundleFile,
    webPageBootstrapBundle,
    webPageBundle,
    webPageMainFile,
    webWorkerBundle,
    webWorkerMainFile,
} from "../projectLayout";
import {checkedProjectFolders, editorAppFolder, siteProjectFolders} from "../projectSites";
import {repoRelative, slashed, SOURCE_ROOT, webDistOf} from "../repoPaths";
import {featureDefines} from "../targets";
import type {HostTarget} from "../targets";
import {fileVersionOf} from "../fileVersion";
import {isPackable, MOST_PACKED_FILE_BYTES, packsOf} from "./filePacks";
import type {PackableFile} from "./filePacks";
import {projectDataFilesUnder} from "./projectDataFiles";
import {buildProjectAssetManifest, projectAssetRegistry} from "./projectAssets";
import {audioClipFormatWarnings} from "./audioClipFormats";
import {outdatedScenesIn, outdatedScenesWarnings} from "../projectData/outdatedScenes";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import {blueprintTraceInGameBundle} from "./blueprintTraceGuard";
import {bundleLogLines} from "./bundleLogs";
import {bundleChunksOf, bundleInputsOf, bundleProjectCode, dynamicallyImportedModules, requireMetafile} from "./bundleMetafile";
import type {BundleChunks, BundleMetafile, MetafileBuildConfig} from "./bundleMetafile";
import {ENGINE_IMPORT_CHECK} from "./engineImportCheck";
import {checkBundleFeatures} from "./featureDetection";
import type {FeatureCheckBundle} from "./featureDetection";
import {targetFeatureReport} from "./featureReport";
import type {TargetFeatureReport} from "./featureReport";
import {writeHomeScreenApp} from "./homeScreenApp";
import {isHomeScreenIcon} from "./homeScreenIcons";
import {withHomeScreenHead} from "./homeScreenPage";
import {writeInPageProjects} from "../inPage/inPageProjectsBuild";
import {staticEditorFolderHeaders} from "../serve/editorFolderHeaders";
import {configuredPublicAddresses} from "../serve/publicAddresses";
import {textWithoutOnlineTilesOrNone} from "./onlineTileMaps";
import {pageReferencesOf} from "./pageReferences";
import {projectPageHtml, withAutostartHead} from "./projectPage";
import {fileVersionsIn, pageWithFileVersions} from "./siteFileVersions";
import {APP_ICON_DIRECTORY, APP_ICON_ICO_FILE, projectIconFilePath} from "./windowBuild";

export interface WebBuildOptions {
    readonly prod: boolean;
    readonly target: HostTarget;
    readonly project?: string;
    readonly regenerate: boolean;
    readonly listing?: BuildListing;
}

export type BuildListing = "summary" | "files";

const WEB = join(SOURCE_ROOT, "hosts", "web");

type BundleRole = "game" | "editor";

interface EntryPoint {
    readonly projectFolder: string;
    readonly source: string;
    readonly output: string;
    readonly siteFolder: string;
    readonly backend?: RenderBackendKind;
    readonly role?: BundleRole;
}

interface SiteProject {
    readonly folder: string;
    readonly slug: string;
}

interface WrittenAssets {
    readonly manifest: ProjectAssetManifest;
    readonly files: readonly string[];
}

interface BuiltProject {
    readonly project: SiteProject;
    readonly manifest: ProjectAssetManifest;
    readonly dataFiles: readonly string[];
    readonly hostedDataFiles: readonly string[];
    readonly assetFiles: readonly string[];
}

interface FirstLoad {
    readonly page: string;
    readonly files: readonly string[];
    readonly upFront: readonly (AssetManifestFile | AssetManifestPack)[];
}

const SITE_PATH_SEPARATOR = "/";
const SITE_PAGE = "index.html";
const LANDING_PAGE = "index.html";
const ISOLATION_SCRIPT = "coi-serviceworker.js";
const ISOLATION_SCRIPT_PARTS: readonly string[] = ["firstVisitIsolation.js", ISOLATION_SCRIPT];
const PAGE_STYLESHEET = "demo.css";
const FAVICON_FILE = "favicon.ico";
const HOST_HEADERS_FILE = "_headers";
const SHOWCASE_STATIC_FILES: readonly string[] = [LANDING_PAGE];
const PROJECT_STATIC_FILES: readonly string[] = [PAGE_STYLESHEET];
const EDITOR_ROLE: BundleRole = "editor";
const DEFAULT_BUNDLE_ROLE: BundleRole = "game";
const SAME_FOLDER = "";
const WEB_TARGET: ProjectTarget = "web";
const OUTPUT_EXTENSION_PLACEHOLDER = "[ext]";
const CHUNK_HASH_PLACEHOLDER = "[hash]";
const CHUNKS_FOLDER = "chunks";
const NO_CHUNKS: BundleChunks = {withEntry: [], onDemand: []};
const GITHUB_PAGES_NO_JEKYLL = ".nojekyll";
const PROJECT_ASSET_LIST = projectAssetManifestPath(WEB_PROJECT_DIRECTORY);
const FILES_WRITTEN_LAST: ReadonlySet<string> = new Set([PROJECT_ASSET_LIST, SITE_PAGE]);

const NO_PACKS: readonly AssetManifestPack[] = [];
const KB = 1024;
const MB = 1024 * 1024;
const DEV_MANIFEST_INDENT_SPACES = 1;

const BACKEND_QUERY = "?backend=";

const MIN_GZIP_SAVING_FRACTION = 0.1;
const MIN_GZIP_BYTES = 64 * KB;
const JSON_EXTENSION = ".json";
const PRECOMPRESSED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".gz", ".zip", ".mp3", ".ogg", ".opus"]);
const GZIP_PART_BYTES = 20 * MB;
const GZIP_LEVEL_MAX = 9;
const GZIP_LEVEL_HOST_TRANSIT = 6;
const PAGES_MAX_FILE_BYTES = 25 * MB;
const PAGES_MAX_FILES = 20_000;

function outputFiles(directory: string): string[] {
    return readdirSync(directory).flatMap(name => {
        const path = join(directory, name);
        return statSync(path).isDirectory() ? outputFiles(path) : [path];
    });
}

function roleOf(entry: EntryPoint): BundleRole {
    return entry.role ?? DEFAULT_BUNDLE_ROLE;
}

function transferBytes(file: AssetManifestFile | AssetManifestPack): number {
    if (file.statOnly === true) return 0;
    return file.gzipParts?.reduce((sum, part) => sum + part, 0) ?? file.size;
}

function packsIn({packs = NO_PACKS}: ProjectAssetManifest): readonly AssetManifestPack[] {
    return packs;
}

function packedPathsIn(manifest: ProjectAssetManifest): ReadonlySet<string> {
    return new Set(packsIn(manifest).flatMap(({files}) => files.map(({path}) => path)));
}

function upFrontFiles(manifest: ProjectAssetManifest): (AssetManifestFile | AssetManifestPack)[] {
    const packed = packedPathsIn(manifest);
    return [...manifest.files.filter(file => !packed.has(file.path)), ...packsIn(manifest)].filter(file => file.statOnly !== true && file.lazy !== true);
}

function hostedAssetFile(projectPath: string, file: AssetManifestFile): AssetManifestFile {
    const listed = {...file, path: posix.join(projectPath, file.path)};
    if (file.statOnly === true) return listed;
    return file.lazy === true ? listed : {...listed, lazy: true, startOf: projectPath};
}

function formatSize(bytes: number): string {
    return bytes < MB ? `${(bytes / KB).toFixed(1)} KiB` : `${(bytes / MB).toFixed(2)} MB`;
}

function guard(problems: readonly string[], message: string): void {
    if (problems.length > 0) throw new CliError(message, problems);
}

function copyInto(fromDirectory: string, names: readonly string[], toDirectory: string): void {
    mkdirSync(toDirectory, {recursive: true});
    for (const name of names) copyFileSync(join(fromDirectory, name), join(toDirectory, name));
}

function writeIsolationScript(toDirectory: string): void {
    writeFileSync(join(toDirectory, ISOLATION_SCRIPT), ISOLATION_SCRIPT_PARTS.map(part => readFileSync(join(WEB, part), "utf8")).join("\n"));
}

function isEditorApp(project: SiteProject): boolean {
    return relative(editorAppFolder(), project.folder) === SAME_FOLDER;
}

function worldWorkerRoleOf(project: SiteProject): BundleRole {
    return isEditorApp(project) ? EDITOR_ROLE : DEFAULT_BUNDLE_ROLE;
}

function projectEntries(project: SiteProject): EntryPoint[] {
    const siteFolder = project.slug, projectFolder = project.folder;
    const workerRole = worldWorkerRoleOf(project);
    return [
        {projectFolder, source: join(projectFolder, WEB_PAGE_BOOTSTRAP_FILE), output: webPageBootstrapBundle(project.slug), siteFolder},
        ...RENDER_BACKEND_KINDS.flatMap((backend): EntryPoint[] => [
            {projectFolder, source: join(projectFolder, webPageMainFile(backend)), output: webPageBundle(project.slug, backend), siteFolder, backend},
            {projectFolder, source: join(projectFolder, webWorkerMainFile(backend)), output: webWorkerBundle(project.slug, backend), siteFolder, backend, role: workerRole},
        ]),
    ];
}

function siteProjectsOf(folders: readonly string[]): SiteProject[] {
    const projects = folders.map((folder): SiteProject => ({folder: realpathSync(folder), slug: projectSlug(folder)}));
    const sharing = projects.filter((project, index) => projects.findIndex(other => other.slug === project.slug) !== index);
    guard(sharing.map(project => `${displayPath(project.folder)} would build into ${project.slug}${SITE_PATH_SEPARATOR} like an earlier project; rename its folder`),
        "two projects share a site folder:");
    return projects;
}

class WebSiteBuild {
    private readonly out: string;
    private readonly entries: readonly EntryPoint[];
    private readonly featureChecks: FeatureCheckBundle[] = [];
    private readonly chunksByBundle = new Map<string, BundleChunks>();

    public constructor(private readonly options: WebBuildOptions, private readonly projects: readonly SiteProject[], private readonly showcase: boolean) {
        this.out = webDistOf(options.prod);
        this.entries = projects.flatMap(projectEntries);
    }

    public async run(): Promise<TargetFeatureReport> {
        this.clearBuiltFolders();

        await this.buildEachEntrySeparately();
        this.writeRootFiles();
        const built: BuiltProject[] = [];
        for (const project of this.projects) built.push(await this.writeProject(project));

        const texts = this.bundleTexts();
        guard(this.editorProtocolMisplaced(texts), "the editor protocol is in the wrong bundles:");
        guard(this.blueprintTraceInGameBundles(texts), "the blueprint trace is in game bundles:");
        guard(this.options.prod ? this.overPagesLimits() : [], "the site exceeds Cloudflare Pages limits:");

        const folders = this.projects.map(project => project.slug + SITE_PATH_SEPARATOR).join(", ");
        console.log(`${this.options.prod ? "production" : "dev"} build of ${folders}${this.showcase ? " and the landing page" : ""} in ${repoRelative(this.out)}`);
        this.report(built);
        for (const warning of [...this.audioClipWarnings(built), ...await this.outdatedScenesWarnings()]) console.warn(`warning: ${warning}`);
        const editorBundles = this.entries.filter(entry => roleOf(entry) === EDITOR_ROLE).length;
        if (this.options.listing === "files") console.log(`guard OK: ${this.entries.length - editorBundles} game bundles free of "${EDITOR_MESSAGE_TYPE}", ${editorBundles} editor bundles carry it`);
        return targetFeatureReport(this.options.target, checkBundleFeatures(this.featureChecks));
    }

    private clearBuiltFolders(): void {
        const folders = this.showcase ? [this.out] : this.projects.map(project => join(this.out, project.slug));
        for (const folder of folders) rmSync(folder, {recursive: true, force: true});
        mkdirSync(this.out, {recursive: true});
    }

    private builtSiteFiles(): string[] {
        if (this.showcase) return outputFiles(this.out);
        const rootFiles = readdirSync(this.out, {withFileTypes: true}).filter(entry => entry.isFile()).map(entry => join(this.out, entry.name));
        return [...rootFiles, ...this.projects.flatMap(project => outputFiles(join(this.out, project.slug)))];
    }

    private audioClipWarnings(built: readonly BuiltProject[]): string[] {
        return built.flatMap(({project, manifest}) => audioClipFormatWarnings(this.options.target, manifest.files.map(file => posix.join(project.slug, file.path))));
    }

    private async outdatedScenesWarnings(): Promise<string[]> {
        const checked = this.projects.flatMap(project => [
            {folder: project.folder, sitePath: project.slug},
            ...hostedProjectPathsOf(project.folder).map(path => ({folder: join(project.folder, path), sitePath: posix.join(project.slug, path)})),
        ]);
        const outdated = await Promise.all(checked.map(async ({folder, sitePath}) => outdatedScenesIn(folder, await projectAssetRegistry(folder)).map(path => posix.join(sitePath, path))));
        return outdatedScenesWarnings(outdated.flat());
    }

    private siteRelative(path: string): string {
        return slashed(relative(this.out, path));
    }

    private bundlePath(entry: EntryPoint): string {
        return join(this.out, entry.siteFolder, webBundleFile(entry.output));
    }

    private bundleTexts(): Map<EntryPoint, string> {
        return new Map(this.entries.map(entry => {
            const bundle = this.siteRelative(this.bundlePath(entry)), {withEntry, onDemand} = this.chunksOf(bundle);
            return [entry, [bundle, ...withEntry, ...onDemand].map(path => readFileSync(join(this.out, path), "utf8")).join("")];
        }));
    }

    private chunksOf(bundle: string): BundleChunks {
        return this.chunksByBundle.get(bundle) ?? NO_CHUNKS;
    }

    private editorProtocolMisplaced(textByEntry: ReadonlyMap<EntryPoint, string>): string[] {
        return [...textByEntry].flatMap(([entry, text]) => {
            const carriesEditor = text.includes(EDITOR_MESSAGE_TYPE);
            const bundle = this.siteRelative(this.bundlePath(entry));
            if (roleOf(entry) === EDITOR_ROLE) return carriesEditor ? [] : [`${bundle}: the editor bundle does not contain "${EDITOR_MESSAGE_TYPE}": the guard no longer matches the protocol`];
            return carriesEditor ? [`${bundle}: a game bundle contains "${EDITOR_MESSAGE_TYPE}", so it reaches the editor`] : [];
        });
    }

    private blueprintTraceInGameBundles(textByEntry: ReadonlyMap<EntryPoint, string>): string[] {
        const modulesByBundle = new Map(this.featureChecks.map(check => [check.name, check.modules]));
        return [...textByEntry].filter(([entry]) => roleOf(entry) !== EDITOR_ROLE).flatMap(([entry, text]) => {
            const name = this.siteRelative(this.bundlePath(entry));
            return blueprintTraceInGameBundle({name, modules: modulesByBundle.get(name) ?? [], text});
        });
    }

    private writeRootFiles(): void {
        const everywhere = readFileSync(join(WEB, HOST_HEADERS_FILE), "utf8");
        writeFileSync(join(this.out, HOST_HEADERS_FILE), this.options.prod ? `${everywhere.trimEnd()}\n${staticEditorFolderHeaders(configuredPublicAddresses())}` : everywhere);
        if (this.showcase) {
            copyInto(WEB, SHOWCASE_STATIC_FILES, this.out);
            writeIsolationScript(this.out);
            copyFileSync(join(APP_ICON_DIRECTORY, APP_ICON_ICO_FILE), join(this.out, FAVICON_FILE));
        }
        writeFileSync(join(this.out, GITHUB_PAGES_NO_JEKYLL), "");
    }

    private async writeProject(project: SiteProject): Promise<BuiltProject> {
        copyInto(WEB, PROJECT_STATIC_FILES, join(this.out, project.slug));
        writeIsolationScript(join(this.out, project.slug));
        copyFileSync(projectIconFilePath(project.folder, APP_ICON_ICO_FILE), join(this.out, project.slug, FAVICON_FILE));
        const page = this.projectPage(project);
        if (this.isInstallable(project)) this.writeHomeScreenAppOf(project);
        if (this.worksWithoutProjectServer(project)) await writeInPageProjects(join(this.out, project.slug));
        const dataFiles = this.writeProjectDataFiles(project, project.folder);
        const assets = await this.writeProjectAssets(project, dataFiles);
        const hostedDataFiles = hostedProjectPathsOf(project.folder).flatMap(path => this.writeProjectDataFiles(project, join(project.folder, path)));
        this.writeAssetListAndPage(project, assets.manifest, page);
        return {project, manifest: assets.manifest, dataFiles, hostedDataFiles, assetFiles: assets.files};
    }

    private writeAssetListAndPage(project: SiteProject, manifest: ProjectAssetManifest, page: string): void {
        const folder = join(this.out, project.slug), listFile = join(folder, PROJECT_ASSET_LIST), pageFile = join(folder, SITE_PAGE);
        if (!this.options.prod) {
            writeFileSync(listFile, JSON.stringify(manifest, null, DEV_MANIFEST_INDENT_SPACES));
            writeFileSync(pageFile, page);
            return;
        }
        const packed = packedPathsIn(manifest), versions = fileVersionsIn(folder, outputFiles(folder).map(path => slashed(relative(folder, path))).filter(path => !packed.has(path)));
        const list = Buffer.from(JSON.stringify({...manifest, versions}));
        writeFileSync(listFile, list);
        writeFileSync(pageFile, this.versionedPage(project, page, {...versions, [PROJECT_ASSET_LIST]: fileVersionOf(list)}));
    }

    private versionedPage(project: SiteProject, page: string, versions: FileVersions): string {
        const {slug} = project;
        const bundles = RENDER_BACKEND_KINDS.flatMap(backend => [webPageBundle(slug, backend), webWorkerBundle(slug, backend)]).map(webBundleFile);
        return pageWithFileVersions(page, {
            name: displayPath(join(project.folder, PROJECT_WEB_PAGE_FILE)),
            siteFolder: slug,
            bootstrap: webBundleFile(webPageBootstrapBundle(slug)),
            filesItAsksFor: [...bundles, PROJECT_ASSET_LIST],
        }, versions);
    }

    private worksWithoutProjectServer(project: SiteProject): boolean {
        return this.options.prod && this.options.target === WEB_TARGET && isEditorApp(project);
    }

    private isInstallable(project: SiteProject): boolean {
        return this.options.target === WEB_TARGET && isWebInstallable(readProjectManifest(project.folder).targets);
    }

    private writeHomeScreenAppOf(project: SiteProject): void {
        const {name, orientation} = readProjectManifest(project.folder);
        writeHomeScreenApp({folder: project.folder, slug: project.slug, name, orientation}, join(this.out, project.slug));
    }

    private projectPage(project: SiteProject): string {
        const handWritten = join(project.folder, PROJECT_WEB_PAGE_FILE);
        const bootstrap = webBundleFile(webPageBootstrapBundle(project.slug));
        const html = existsSync(handWritten) ? readFileSync(handWritten, "utf8") : this.generatedPageHtml(project, bootstrap);
        const startingHtml = withAutostartHead(html, displayPath(handWritten));
        const page = this.isInstallable(project) ? withHomeScreenHead(startingHtml, displayPath(handWritten), readProjectManifest(project.folder).name) : startingHtml;
        if (!pageReferencesOf(page, project.slug).includes(posix.join(project.slug, bootstrap))) {
            throw new CliError(`${displayPath(handWritten)} does not load ${bootstrap}, the script that starts the game; add <script type="module" src="${bootstrap}"></script>`);
        }
        return page;
    }

    private generatedPageHtml(project: SiteProject, bootstrap: string): string {
        const manifest = readProjectManifest(project.folder);
        return projectPageHtml({
            title: manifest.name,
            defaultBackend: targetSettingsOf(manifest.targets, WEB_TARGET).backend,
            script: bootstrap,
            stylesheet: PAGE_STYLESHEET,
            isolationScript: ISOLATION_SCRIPT,
            favicon: FAVICON_FILE,
        });
    }

    private projectFileTarget(project: SiteProject, path: string, source: string): string {
        const directory = join(this.out, project.slug);
        const target = join(directory, path);
        if (!isInside(directory, target)) throw new CliError(`${displayPath(source)} is outside ${displayPath(project.folder)}; a web build ships only files inside the project folder`);
        if (existsSync(target) || FILES_WRITTEN_LAST.has(slashed(relative(directory, target)))) throw new CliError(`${displayPath(source)} would overwrite ${this.siteRelative(target)}, which the web build writes itself; rename it`);
        mkdirSync(dirname(target), {recursive: true});
        return target;
    }

    private gzipPartSizesIfWorthIt(bytes: Uint8Array, target: string): number[] | undefined {
        const compressed = gzipSync(bytes, {level: GZIP_LEVEL_MAX});
        if (compressed.length > bytes.length * (1 - MIN_GZIP_SAVING_FRACTION)) return undefined;
        const parts: number[] = [];
        for (let offset = 0; offset < compressed.length; offset += GZIP_PART_BYTES) {
            const part = compressed.subarray(offset, offset + GZIP_PART_BYTES);
            writeFileSync(gzipPartPath(target, parts.length), part);
            parts.push(part.length);
        }
        return parts;
    }

    private shouldGzip(file: AssetManifestFile): boolean {
        return this.options.prod && file.size >= MIN_GZIP_BYTES && !PRECOMPRESSED_EXTENSIONS.has(extname(file.path).toLowerCase());
    }

    private shippedBytes(source: string): Uint8Array {
        const bytes = readFileSync(source);
        const isCompacted = this.options.prod && extname(source).toLowerCase() === JSON_EXTENSION;
        return isCompacted ? Buffer.from(JSON.stringify(JSON.parse(bytes.toString("utf8")))) : bytes;
    }

    private async projectAssetManifest(project: SiteProject): Promise<ProjectAssetManifest> {
        const manifestIn = async (folder: string) => buildProjectAssetManifest(folder, WEB_PROJECT_DIRECTORY, nodePlatform(), await projectAssetRegistry(folder));
        const own = await manifestIn(project.folder);
        const files = [...own.files];
        for (const path of hostedProjectPathsOf(project.folder)) {
            const hosted = await manifestIn(join(project.folder, path));
            files.push(...hosted.files.map(file => hostedAssetFile(path, file)));
        }
        return {...own, files};
    }

    private async writeProjectAssets(project: SiteProject, dataFiles: readonly string[]): Promise<WrittenAssets> {
        const built = await this.projectAssetManifest(project), splashFiles = new Set(built.splashFiles), packable: PackableFile[] = [];
        const written: string[] = [];
        const files = built.files.map((sourceFile): AssetManifestFile => {
            if (sourceFile.statOnly === true) return sourceFile;
            const source = join(project.folder, sourceFile.path);
            const target = this.projectFileTarget(project, sourceFile.path, source);
            const bytes = this.shippedBytes(source);
            const file: AssetManifestFile = {...sourceFile, size: bytes.length};
            if (this.shouldGzip(file)) {
                const gzipParts = this.gzipPartSizesIfWorthIt(bytes, target);
                if (gzipParts !== undefined) {
                    written.push(...gzipParts.map((_, part) => this.siteRelative(gzipPartPath(target, part))));
                    return {...file, gzipParts};
                }
            }
            if (this.options.prod && isPackable(file, splashFiles)) packable.push({path: file.path, bytes, startOf: file.startOf});
            writeFileSync(target, bytes);
            written.push(this.siteRelative(target));
            return file;
        });
        const packs = this.writePacks(project, [...packable, ...this.packableDataFiles(project, dataFiles)]);
        written.push(...packs.flatMap(({path, gzipParts}) => gzipParts === undefined ? [path] : gzipParts.map((_, part) => gzipPartPath(path, part))).map(path => posix.join(project.slug, path)));
        const manifest: ProjectAssetManifest = {prefabs: built.prefabs, files, ...(packs.length === 0 ? {} : {packs}), ...(built.splashFiles === undefined ? {} : {splashFiles: built.splashFiles})};
        return {manifest, files: written};
    }

    private packableDataFiles(project: SiteProject, dataFiles: readonly string[]): PackableFile[] {
        if (!this.options.prod) return [];
        return dataFiles.filter(path => this.sizeOf(path) <= MOST_PACKED_FILE_BYTES).map(path => ({path: posix.relative(project.slug, path), bytes: readFileSync(join(this.out, path))}));
    }

    private writePacks(project: SiteProject, files: readonly PackableFile[]): AssetManifestPack[] {
        return packsOf(files).map(({path, bytes, files: places, startOf}): AssetManifestPack => {
            const target = this.projectFileTarget(project, path, join(project.folder, path)), gzipParts = this.gzipPartSizesIfWorthIt(bytes, target);
            if (gzipParts === undefined) writeFileSync(target, bytes);
            return {path, size: bytes.length, ...(gzipParts === undefined ? {} : {gzipParts}), ...(startOf === undefined ? {} : {lazy: true}), files: places};
        });
    }

    private writeProjectDataFiles(project: SiteProject, folder: string): string[] {
        return projectDataFilesUnder(folder).map(source => {
            const target = this.projectFileTarget(project, relative(project.folder, source), source);
            const text = this.options.target !== WEB_TARGET ? undefined : textWithoutOnlineTilesOrNone(source, () => readFileSync(source, "utf8"));
            if (text === undefined) copyFileSync(source, target);
            else writeFileSync(target, text);
            return this.siteRelative(target);
        });
    }

    private overPagesLimits(): string[] {
        const files = outputFiles(this.out);
        const oversized = files.filter(path => statSync(path).size > PAGES_MAX_FILE_BYTES)
            .map(path => `${this.siteRelative(path)}: ${formatSize(statSync(path).size)} exceeds the ${formatSize(PAGES_MAX_FILE_BYTES)} per-file limit`);
        return files.length > PAGES_MAX_FILES ? [...oversized, `${files.length} files exceed the ${PAGES_MAX_FILES}-file limit`] : oversized;
    }

    private sizeOf(path: string): number {
        return statSync(join(this.out, path)).size;
    }

    private fileList(paths: readonly string[]): string {
        return `${paths.length} files, ${formatSize(paths.reduce((sum, path) => sum + this.sizeOf(path), 0))} (${paths.join(", ")})`;
    }

    private transitGzippedSizeOf(path: string): number {
        if (!/\.(html|css|js|json)$/.test(path)) return this.sizeOf(path);
        return gzipSync(readFileSync(join(this.out, path)), {level: GZIP_LEVEL_HOST_TRANSIT}).length;
    }

    private pageReferences(page: string): string[] {
        return pageReferencesOf(readFileSync(join(this.out, page), "utf8"), posix.dirname(page));
    }

    private pageResources(page: string): string[] {
        return this.pageReferences(page).filter(path => existsSync(join(this.out, path)) && !isHomeScreenIcon(path));
    }

    private firstLoads(built: readonly BuiltProject[]): FirstLoad[] {
        const landing: FirstLoad[] = this.showcase ? [{page: LANDING_PAGE, files: [LANDING_PAGE, ...this.pageResources(LANDING_PAGE)], upFront: []}] : [];
        return [
            ...landing,
            ...built.flatMap(({project, manifest, dataFiles}) => {
                const page = posix.join(project.slug, SITE_PAGE), packed = packedPathsIn(manifest);
                return RENDER_BACKEND_KINDS.map((backend): FirstLoad => {
                    const worker = posix.join(project.slug, webBundleFile(webWorkerBundle(project.slug, backend)));
                    return {
                        page: `${project.slug}${SITE_PATH_SEPARATOR}${BACKEND_QUERY}${backend}`,
                        files: [
                            page,
                            ...this.pageResources(page),
                            posix.join(project.slug, webBundleFile(webPageBundle(project.slug, backend))),
                            worker,
                            ...this.chunksOf(worker).withEntry,
                            posix.join(project.slug, PROJECT_ASSET_LIST),
                            ...dataFiles.filter(path => !packed.has(posix.relative(project.slug, path))),
                        ],
                        upFront: upFrontFiles(manifest),
                    };
                });
            }),
        ];
    }

    private report(built: readonly BuiltProject[]): void {
        const listsFiles = this.options.listing === "files";
        if (listsFiles) this.reportFiles(built);
        if (listsFiles || built.length === 1) this.reportFirstLoads(built);
        if (listsFiles) this.reportAssets(built);
        const site = this.builtSiteFiles();
        console.log(`site: ${site.length} files, ${formatSize(site.reduce((sum, path) => sum + this.sizeOf(this.siteRelative(path)), 0))} total${listsFiles ? "" : "; --files lists them"}`);
    }

    private reportFiles(built: readonly BuiltProject[]): void {
        const site = this.builtSiteFiles().map(path => this.siteRelative(path)).sort();
        const projectFiles = new Set(built.flatMap(project => [...project.dataFiles, ...project.hostedDataFiles, ...project.assetFiles]));
        for (const path of site.filter(path => !projectFiles.has(path))) {
            const gzipped = /\.(js|css|html)$/.test(path) ? `  (gzip ${(this.transitGzippedSizeOf(path) / KB).toFixed(1)} KiB)` : "";
            console.log(`${path}  ${(this.sizeOf(path) / KB).toFixed(1)} KiB${gzipped}`);
        }
        for (const {project, dataFiles, hostedDataFiles} of built) {
            console.log(`${project.slug} project data: ${this.fileList(dataFiles)}`);
            if (hostedDataFiles.length > 0) console.log(`${project.slug} data of the projects it hosts: ${this.fileList(hostedDataFiles)}`);
        }
        for (const [bundle, {onDemand}] of this.chunksByBundle) if (onDemand.length > 0) console.log(`${bundle} code on demand: ${this.fileList(onDemand)}`);

    }

    private reportFirstLoads(built: readonly BuiltProject[]): void {
        for (const {page, files, upFront} of this.firstLoads(built)) {
            const assetBytes = upFront.reduce((sum, file) => sum + transferBytes(file), 0);
            const onDisk = files.reduce((sum, path) => sum + this.sizeOf(path), 0) + assetBytes;
            const gzipped = files.reduce((sum, path) => sum + this.transitGzippedSizeOf(path), 0) + assetBytes;
            console.log(`first load ${page}: ${formatSize(onDisk)} (${formatSize(gzipped)} with text gzipped in transit)`
                + (assetBytes === 0 ? "" : `, of which ${upFront.length} asset files ${formatSize(assetBytes)}`));
        }
    }

    private reportAssets(built: readonly BuiltProject[]): void {
        for (const {project, manifest} of built) {
            if (manifest.files.length === 0) continue;
            const onDemand = manifest.files.filter(file => file.lazy === true);
            const statOnly = manifest.files.filter(file => file.statOnly === true);
            const compressed = manifest.files.filter(file => file.gzipParts !== undefined);
            console.log(`${project.slug} assets: ${upFrontFiles(manifest).length} files fetched before the game starts, ${onDemand.length} when the game first loads them`
                + ` (${formatSize(onDemand.reduce((sum, file) => sum + transferBytes(file), 0))}), ${statOnly.length} listed for their size only`
                + (compressed.length === 0 ? "" : `; gzip-compressed: ${compressed.map(file => `${file.path} ${formatSize(file.size)} -> ${formatSize(transferBytes(file))} in ${file.gzipParts!.length} part(s)`).join(", ")}`));
            const byPath = new Map(manifest.files.map(file => [file.path, file]));
            for (const prefab of manifest.prefabs) {
                const lazy = prefab.files.map(path => byPath.get(path)!).filter(file => file.lazy === true);
                if (lazy.length > 0) console.log(`on-demand model ${prefab.name}: ${formatSize(lazy.reduce((sum, file) => sum + transferBytes(file), 0))} fetched when the game first loads it`);
            }
        }
    }

    private bundleConfig(entry: EntryPoint): MetafileBuildConfig {
        return {
            entrypoints: [entry.source],
            outdir: join(this.out, entry.siteFolder),
            naming: `${entry.output}.${OUTPUT_EXTENSION_PLACEHOLDER}`,
            target: "browser",
            sourcemap: this.options.prod ? "none" : "linked",
            minify: this.options.prod,
            metafile: true,
            throw: false,
            define: {[DEV_RELOAD_DEFINE]: JSON.stringify(!this.options.prod), ...featureDefines(this.options.target)},
            plugins: [ENGINE_IMPORT_CHECK],
        };
    }

    private splitBundleConfig(entry: EntryPoint): MetafileBuildConfig {
        return {
            ...this.bundleConfig(entry),
            splitting: true,
            naming: {
                entry: `${entry.output}.${OUTPUT_EXTENSION_PLACEHOLDER}`,
                chunk: `${CHUNKS_FOLDER}/${entry.output}-${CHUNK_HASH_PLACEHOLDER}.${OUTPUT_EXTENSION_PLACEHOLDER}`,
            },
        };
    }

    private async bundled(entry: EntryPoint, config: MetafileBuildConfig): Promise<BundleMetafile> {
        const result = await bundleProjectCode(entry.projectFolder, config);
        if (!result.success) throw new CliError(`bundling ${repoRelative(entry.source)} failed:`, bundleLogLines(result.logs));
        return requireMetafile(result, this.siteRelative(this.bundlePath(entry)));
    }

    private importsProjectCodeOnDemand(metafile: BundleMetafile): boolean {
        return dynamicallyImportedModules(metafile).some(module => this.projects.some(project => isInside(project.folder, module)));
    }

    private async buildEachEntrySeparately(): Promise<void> {
        for (const entry of this.entries) {
            const bundle = this.siteRelative(this.bundlePath(entry));
            let metafile = await this.bundled(entry, this.bundleConfig(entry));
            if (this.importsProjectCodeOnDemand(metafile)) {
                metafile = await this.bundled(entry, this.splitBundleConfig(entry));
                const inSite = (path: string) => posix.join(entry.siteFolder, path);
                const chunks = bundleChunksOf(entry.source, metafile);
                this.chunksByBundle.set(bundle, {withEntry: chunks.withEntry.map(inSite), onDemand: chunks.onDemand.map(inSite)});
            }
            this.featureChecks.push({...bundleInputsOf(entry.source, metafile), name: bundle, target: this.options.target});
        }
    }
}

function regenerate(folders: readonly string[]): void {
    for (const folder of folders) reportGeneratedFiles(writeGeneratedFiles(folder), "regenerate");
}

export function regenerateCheckedProjects(): void {
    regenerate(checkedProjectFolders());
}

export async function buildWebSite(options: WebBuildOptions): Promise<TargetFeatureReport> {
    const folders = siteProjectFolders(options.project);
    if (options.regenerate) regenerate(folders);
    return await new WebSiteBuild(options, siteProjectsOf(folders), options.project === undefined).run();
}
