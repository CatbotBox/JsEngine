import {copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync} from "fs";
import {dirname, extname, join, posix, relative} from "path";
import {gzipSync} from "zlib";
import {encodePng} from "../../engine/assets/image/png";
import {nodeDeflate, nodePlatform} from "../../hosts/terminal";
import {gzipPartPath} from "../../hosts/server";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import {EDITOR_MESSAGE_TYPE} from "../../editor/editorProtocol";
import {DEV_RELOAD_DEFINE} from "../../hosts/web/devReload";
import type {AssetManifestFile, ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {CliError} from "../cliArguments";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import {writeGeneratedFiles} from "../generate/generatedFiles";
import {isInside} from "../generate/projectSources";
import {displayPath, hostedProjectPathsOf, readProjectManifest} from "../project";
import {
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
import {repoRelative, slashed, webDistOf} from "../repoPaths";
import {featureDefines} from "../targets";
import type {HostTarget} from "../targets";
import {fileVersionOf} from "../fileVersion";
import {buildProjectAssetManifest, projectAssetRegistry} from "./projectAssets";
import {audioClipFormatWarnings} from "./audioClipFormats";
import {outdatedScenesIn, outdatedScenesWarnings} from "../projectData/outdatedScenes";
import {reportGeneratedFiles} from "../generate/generatedFilesReport";
import {blueprintTraceInGameBundle} from "./blueprintTraceGuard";
import {bundleChunksOf, bundleInputsOf, bundleProjectCode, dynamicallyImportedModules, requireMetafile} from "./bundleMetafile";
import type {BundleChunks, BundleMetafile, MetafileBuildConfig} from "./bundleMetafile";
import {ENGINE_IMPORT_CHECK} from "./engineImportCheck";
import {checkBundleFeatures} from "./featureDetection";
import type {FeatureCheckBundle} from "./featureDetection";
import {targetFeatureReport} from "./featureReport";
import type {TargetFeatureReport} from "./featureReport";
import {FAVICON_FILE, FILES_WRITTEN_LAST, gamePageOf, GITHUB_PAGES_NO_JEKYLL, HomeScreen, homeScreenOnWeb, ISOLATION_SCRIPT, PROJECT_ASSET_LIST, PROJECT_STATIC_FILES, ROOT_STATIC_FILES, SITE_PAGE, versionedGamePage, WEB_HOST_FOLDER} from "./gamePage";
import type {SiteProject} from "./gamePage";
import {HOME_SCREEN_MANIFEST_FILE, homeScreenManifestText} from "./homeScreenApp";
import {HOME_SCREEN_ICON_FOLDER, homeScreenIconFiles, isHomeScreenIcon} from "./homeScreenIcons";
import {writeInPageProjects} from "../inPage/inPageProjectsBuild";
import {pageReferencesOf} from "./pageReferences";
import {compactedAsset, gzipPartsIfWorthIt, isWorthCompressing, projectDataFilesUnder} from "./shippedFiles";
import {fileVersionsIn} from "./siteFileVersions";
import {APP_ICON_DIRECTORY, APP_ICON_ICO_FILE, projectIconFilePath} from "./projectIcon";

export interface WebBuildOptions {
    readonly prod: boolean;
    readonly target: HostTarget;
    readonly project?: string;
    readonly regenerate: boolean;
    readonly siteFolder?: string;
}

type BundleRole = "game" | "editor";

interface EntryPoint {
    readonly projectFolder: string;
    readonly source: string;
    readonly output: string;
    readonly siteFolder: string;
    readonly backend?: RenderBackendKind;
    readonly role?: BundleRole;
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
    readonly upFront: readonly AssetManifestFile[];
}

const SITE_PATH_SEPARATOR = "/";
const LANDING_PAGE = "index.html";
const SHOWCASE_STATIC_FILES: readonly string[] = [LANDING_PAGE, ISOLATION_SCRIPT];
const EDITOR_ROLE: BundleRole = "editor";
const DEFAULT_BUNDLE_ROLE: BundleRole = "game";
const SAME_FOLDER = "";
const WEB_TARGET: ProjectTarget = "web";
const OUTPUT_EXTENSION_PLACEHOLDER = "[ext]";
const CHUNK_HASH_PLACEHOLDER = "[hash]";
const CHUNKS_FOLDER = "chunks";
const NO_CHUNKS: BundleChunks = {withEntry: [], onDemand: []};

const KB = 1024;
const MB = 1024 * 1024;
const DEV_MANIFEST_INDENT_SPACES = 1;

const BACKEND_QUERY = "?backend=";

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

function transferBytes(file: AssetManifestFile): number {
    if (file.statOnly === true) return 0;
    return file.gzipParts?.reduce((sum, part) => sum + part, 0) ?? file.size;
}

function upFrontFiles(manifest: ProjectAssetManifest): AssetManifestFile[] {
    return manifest.files.filter(file => file.statOnly !== true && file.lazy !== true);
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
        this.out = options.siteFolder ?? webDistOf(options.prod);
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
        console.log(`guard OK: ${this.entries.length - editorBundles} game bundles free of "${EDITOR_MESSAGE_TYPE}", ${editorBundles} editor bundles carry it`);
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
        copyInto(WEB_HOST_FOLDER, ROOT_STATIC_FILES, this.out);
        if (this.showcase) {
            copyInto(WEB_HOST_FOLDER, SHOWCASE_STATIC_FILES, this.out);
            copyFileSync(join(APP_ICON_DIRECTORY, APP_ICON_ICO_FILE), join(this.out, FAVICON_FILE));
        }
        writeFileSync(join(this.out, GITHUB_PAGES_NO_JEKYLL), "");
    }

    private async writeProject(project: SiteProject): Promise<BuiltProject> {
        copyInto(WEB_HOST_FOLDER, PROJECT_STATIC_FILES, join(this.out, project.slug));
        copyFileSync(projectIconFilePath(project.folder, APP_ICON_ICO_FILE), join(this.out, project.slug, FAVICON_FILE));
        const page = gamePageOf(project, this.homeScreenOf(project));
        if (this.homeScreenOf(project) === HomeScreen.Offered) this.writeHomeScreenAppOf(project);
        if (this.worksWithoutProjectServer(project)) await writeInPageProjects(join(this.out, project.slug));
        const assets = await this.writeProjectAssets(project);
        const dataFiles = this.writeProjectDataFiles(project, project.folder);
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
        const versions = fileVersionsIn(folder, outputFiles(folder).map(path => slashed(relative(folder, path))));
        const list = Buffer.from(JSON.stringify({...manifest, versions}));
        writeFileSync(listFile, list);
        writeFileSync(pageFile, versionedGamePage(project, page, {...versions, [PROJECT_ASSET_LIST]: fileVersionOf(list)}));
    }

    private worksWithoutProjectServer(project: SiteProject): boolean {
        return this.options.prod && this.options.target === WEB_TARGET && isEditorApp(project);
    }

    private homeScreenOf(project: SiteProject): HomeScreen {
        return this.options.target === WEB_TARGET ? homeScreenOnWeb(project.folder) : HomeScreen.Absent;
    }

    private writeHomeScreenAppOf(project: SiteProject): void {
        const {name, orientation} = readProjectManifest(project.folder), siteFolder = join(this.out, project.slug);
        writeFileSync(join(siteFolder, HOME_SCREEN_MANIFEST_FILE), homeScreenManifestText({slug: project.slug, name, orientation}));
        mkdirSync(join(siteFolder, HOME_SCREEN_ICON_FOLDER), {recursive: true});
        for (const {file, image: {sizePx, rgba}} of homeScreenIconFiles(project.folder, {fileSystem: DISK_FILE_SYSTEM, inflate: nodePlatform().inflate})) writeFileSync(join(siteFolder, file), encodePng(sizePx, sizePx, rgba, nodeDeflate));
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
        return gzipPartsIfWorthIt(gzipSync(bytes, {level: GZIP_LEVEL_MAX}), bytes.length)?.map((part, index) => {
            writeFileSync(gzipPartPath(target, index), part);
            return part.length;
        });
    }

    private shippedBytes(source: string): Uint8Array {
        const bytes = new Uint8Array(readFileSync(source));
        return this.options.prod ? compactedAsset(source, bytes) : bytes;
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

    private async writeProjectAssets(project: SiteProject): Promise<WrittenAssets> {
        const built = await this.projectAssetManifest(project);
        const written: string[] = [];
        const files = built.files.map((sourceFile): AssetManifestFile => {
            if (sourceFile.statOnly === true) return sourceFile;
            const source = join(project.folder, sourceFile.path);
            const target = this.projectFileTarget(project, sourceFile.path, source);
            const bytes = this.shippedBytes(source);
            const file: AssetManifestFile = {...sourceFile, size: bytes.length};
            if (this.options.prod && isWorthCompressing(file.path, file.size)) {
                const gzipParts = this.gzipPartSizesIfWorthIt(bytes, target);
                if (gzipParts !== undefined) {
                    written.push(...gzipParts.map((_, part) => this.siteRelative(gzipPartPath(target, part))));
                    return {...file, gzipParts};
                }
            }
            writeFileSync(target, bytes);
            written.push(this.siteRelative(target));
            return file;
        });
        const manifest: ProjectAssetManifest = {prefabs: built.prefabs, files, ...(built.splashFiles === undefined ? {} : {splashFiles: built.splashFiles})};
        return {manifest, files: written};
    }

    private writeProjectDataFiles(project: SiteProject, folder: string): string[] {
        return projectDataFilesUnder(folder).map(source => {
            const target = this.projectFileTarget(project, relative(project.folder, source), source);
            copyFileSync(source, target);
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
                const page = posix.join(project.slug, SITE_PAGE);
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
                            ...dataFiles,
                        ],
                        upFront: upFrontFiles(manifest),
                    };
                });
            }),
        ];
    }

    private report(built: readonly BuiltProject[]): void {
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

        for (const {page, files, upFront} of this.firstLoads(built)) {
            const assetBytes = upFront.reduce((sum, file) => sum + transferBytes(file), 0);
            const onDisk = files.reduce((sum, path) => sum + this.sizeOf(path), 0) + assetBytes;
            const gzipped = files.reduce((sum, path) => sum + this.transitGzippedSizeOf(path), 0) + assetBytes;
            console.log(`first load ${page}: ${formatSize(onDisk)} (${formatSize(gzipped)} with text gzipped in transit)`
                + (assetBytes === 0 ? "" : `, of which ${upFront.length} asset files ${formatSize(assetBytes)}`));
        }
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
        console.log(`site: ${site.length} files, ${formatSize(site.reduce((sum, path) => sum + this.sizeOf(path), 0))} total`);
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
        if (!result.success) throw new CliError(`bundling ${repoRelative(entry.source)} failed:`, result.logs.map(String));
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
