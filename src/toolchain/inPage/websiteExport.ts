import {join, relative} from "path";
import {encodePng} from "../../engine/assets/image/png";
import {inflate} from "../../engine/assets/image/inflate";
import {LEADERBOARD_SETTINGS_TYPE_NAME} from "../../engine/leaderboards";
import {SERVER_TARGET} from "../../engine/project/projectTargets";
import {projectRelativePath} from "../../engine/project/projectPaths";
import type {ProjectManifest} from "../../engine/project/projectManifest";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import {projectFileVersionOf} from "../../editor/project/projectFileVersions";
import {compressedBytes, zipOf} from "../../editor/project/projectZip";
import {gzipPartPath} from "../../hosts/server/gzipPartPath";
import type {FileVersions} from "../../hosts/web/fileVersions";
import type {AssetManifestFile, ProjectAssetManifest} from "../../hosts/web/projectAssetManifest";
import {audioClipFormatOf} from "../build/audioClipFormats";
import {
    FAVICON_FILE,
    FILES_WRITTEN_LAST,
    gamePageOf,
    GITHUB_PAGES_NO_JEKYLL,
    HomeScreen,
    homeScreenOnWeb,
    PROJECT_ASSET_LIST,
    PROJECT_STATIC_FILES,
    ROOT_STATIC_FILES,
    SITE_PAGE,
    versionedGamePage,
    WEB_HOST_FOLDER,
} from "../build/gamePage";
import type {SiteProject} from "../build/gamePage";
import {HOME_SCREEN_MANIFEST_FILE, homeScreenManifestText} from "../build/homeScreenApp";
import {homeScreenIconFiles} from "../build/homeScreenIcons";
import {projectAssetSourcesOf} from "../build/projectAssetSources";
import {APP_ICON_ICO_FILE, projectIconFilePath} from "../build/projectIcon";
import {compactedAsset, gzipPartsIfWorthIt, isWorthCompressing, projectDataFilesUnder} from "../build/shippedFiles";
import {CliError} from "../cliArguments";
import type {MemoryFileSystem} from "../files/memoryFileSystem";
import {readProjectManifest} from "../project";
import {GENERATED_SCHEMAS_FILE, WEB_PAGE_BOOTSTRAP_FILE, webBundleFile, webPageBootstrapBundle, webPageBundle, webPageMainFile, webWorkerBundle, webWorkerMainFile} from "../projectLayout";
import {slashed} from "../repoPaths";
import {featureDefines} from "../targets";
import {ASSET_LISTING_MAIN, ASSET_LISTING_MAIN_FILE} from "./assetListingEntry";
import type {AssetListing, AssetListingAnswer, AssetListingRequest} from "./assetListingEntry";
import type {EngineParts} from "./engineParts";
import {engineInParts} from "./linkedEngine";
import {LinkedFor, ModuleLinker} from "./moduleLinker";

export type AssetLister = (listingCode: string, request: AssetListingRequest) => Promise<AssetListingAnswer>;

export interface WebsiteExportOptions {
    readonly fileSystem: MemoryFileSystem;
    readonly engine: EngineParts;
    readonly listAssets: AssetLister;
    readonly nowMs: () => number;
    readonly letOthersWork: () => Promise<void>;
}

interface SiteScript {
    readonly source: string;
    readonly file: string;
}

interface ListingCode {
    readonly code: string;
    readonly request: AssetListingRequest;
}

const WEB_TARGET = "web";
const FILE_VERSION_DIGITS = 16;
const NO_DEFLATED_BYTES = new Uint8Array(0);
const NO_LISTING: AssetListing = {manifest: {prefabs: [], files: []}, writtenFiles: []};
export const HOSTED_PROJECTS_NOT_EXPORTED = "This project shows other projects inside itself. Only the engine on your own computer can make a website of it: jsengine build --target web --prod.";
export const UNCERTAIN_SOUNDS = "Browsers differ in playing Ogg and Opus sounds (older Safari plays neither); .wav and .mp3 play everywhere. This game has";
export const SCORES_LEFT_OUT = "Online scores are left out: they need the server that comes with the engine (jsengine serve), and a plain web host has none.";
export const NETWORK_LEFT_OUT = "Network games and matches are left out: they need a game server, and a plain web host has none.";

function siteScriptsOf(slug: string): readonly SiteScript[] {
    return [
        {source: WEB_PAGE_BOOTSTRAP_FILE, file: webBundleFile(webPageBootstrapBundle(slug))},
        ...RENDER_BACKEND_KINDS.map(backend => ({source: webPageMainFile(backend), file: webBundleFile(webPageBundle(slug, backend))})),
        ...RENDER_BACKEND_KINDS.map(backend => ({source: webWorkerMainFile(backend), file: webBundleFile(webWorkerBundle(slug, backend))})),
    ];
}

function leftOutOf({resources = [], targets}: ProjectManifest): readonly string[] {
    return [
        ...resources.some(({type}) => type === LEADERBOARD_SETTINGS_TYPE_NAME) ? [SCORES_LEFT_OUT] : [],
        ...targets?.[SERVER_TARGET] === undefined ? [] : [NETWORK_LEFT_OUT],
    ];
}

function soundWarningsOf({files}: ProjectAssetManifest): readonly string[] {
    const uncertain = files.map(({path}) => path).filter(path => audioClipFormatOf(WEB_TARGET, path)?.varyingSupport !== undefined);
    return uncertain.length === 0 ? [] : [`${UNCERTAIN_SOUNDS} ${uncertain.join(", ")}`];
}

export function requireNoHostedProjects({projects = []}: ProjectManifest): void {
    if (projects.length > 0) throw new CliError(HOSTED_PROJECTS_NOT_EXPORTED);
}

async function pngOf(sizePx: number, rgba: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
    let scanlines: Uint8Array = NO_DEFLATED_BYTES;
    encodePng(sizePx, sizePx, rgba, bytes => {
        scanlines = bytes;
        return NO_DEFLATED_BYTES;
    });
    const deflated = await compressedBytes(scanlines.slice(), "deflate");
    return encodePng(sizePx, sizePx, rgba, () => deflated).slice();
}

export class WebsiteExport {
    public readonly warnings: string[] = [];
    private readonly site = new Map<string, Uint8Array<ArrayBuffer>>();
    private readonly manifest: ProjectManifest;
    private listingCode: ListingCode | undefined;

    public constructor(private readonly project: SiteProject, private readonly options: WebsiteExportOptions) {
        this.manifest = readProjectManifest(project.folder, options.fileSystem);
        this.warnings.push(...leftOutOf(this.manifest));
    }

    public async addCode(): Promise<void> {
        const linker = new ModuleLinker(this.options.fileSystem, LinkedFor.Website);
        for (const {source, file} of siteScriptsOf(this.project.slug)) {
            await this.options.letOthersWork();
            this.add(file, this.linked(linker, source));
        }
        this.listingCode = this.listingCodeWith(linker);
    }

    public async addFiles(): Promise<void> {
        const {fileSystem} = this.options, {folder} = this.project;
        for (const file of PROJECT_STATIC_FILES) this.add(file, fileSystem.readBytes(join(WEB_HOST_FOLDER, file)));
        this.add(FAVICON_FILE, fileSystem.readBytes(projectIconFilePath(folder, APP_ICON_ICO_FILE, fileSystem)));
        const homeScreen = homeScreenOnWeb(folder, fileSystem), page = gamePageOf(this.project, homeScreen, fileSystem);
        if (homeScreen === HomeScreen.Offered) await this.addHomeScreenApp();
        const manifest = await this.addAssets(await this.assetListing());
        for (const path of projectDataFilesUnder(folder, fileSystem)) this.addProjectFile(slashed(relative(folder, path)), fileSystem.readBytes(path));
        this.warnings.push(...soundWarningsOf(manifest));
        await this.addAssetListAndPage(manifest, page);
        for (const file of ROOT_STATIC_FILES) this.add(file, fileSystem.readBytes(join(WEB_HOST_FOLDER, file)));
        this.add(GITHUB_PAGES_NO_JEKYLL, "");
    }

    public async zip(): Promise<Uint8Array<ArrayBuffer>> {
        const modifiedMs = this.options.nowMs();
        return await zipOf([...this.site].map(([path, bytes]) => ({path, bytes, modifiedMs})));
    }

    private linked(linker: ModuleLinker, source: string): string {
        const {folder} = this.project;
        const result = linker.link({projectFolder: folder, entry: join(folder, source), engine: engineInParts(this.options.engine), constants: featureDefines(WEB_TARGET)});
        if (!result.ok) throw new CliError("The game code did not build:", result.errors);
        return result.code;
    }

    private listingCodeWith(linker: ModuleLinker): ListingCode | undefined {
        const {fileSystem} = this.options, {folder} = this.project, main = join(folder, ASSET_LISTING_MAIN_FILE);
        if (!fileSystem.exists(join(folder, GENERATED_SCHEMAS_FILE))) return undefined;
        fileSystem.writeText(main, ASSET_LISTING_MAIN);
        try {
            return {code: this.linked(linker, ASSET_LISTING_MAIN_FILE), request: {sources: projectAssetSourcesOf(folder, fileSystem), files: this.projectFiles(folder)}};
        } finally {
            fileSystem.remove(main);
        }
    }

    private projectFiles(folder: string): AssetListingRequest["files"] {
        const {fileSystem} = this.options;
        return fileSystem.entriesOf(folder).flatMap(entry => {
            const place = join(folder, entry.name);
            return entry.isDirectory() ? this.projectFiles(place) : [{path: slashed(relative(this.project.folder, place)), bytes: fileSystem.readBytes(place), mtimeMs: fileSystem.writtenAtMs(place)}];
        });
    }

    private async assetListing(): Promise<AssetListing> {
        if (this.listingCode === undefined) return NO_LISTING;
        const answer = await this.options.listAssets(this.listingCode.code, this.listingCode.request);
        if ("error" in answer) throw new CliError("The files that the game loads could not be listed:", [answer.error]);
        return answer.listing;
    }

    private async addAssets({manifest, writtenFiles}: AssetListing): Promise<ProjectAssetManifest> {
        const written = new Map(writtenFiles.map(({path, bytes}) => [path, bytes])), files: AssetManifestFile[] = [];
        for (const {path, size, mtimeMs, lazy, statOnly} of manifest.files) {
            const listed = {path, size, mtimeMs, ...lazy === true ? {lazy} : {}};
            if (statOnly === true) files.push({...listed, statOnly});
            else files.push(await this.addedAsset(listed, compactedAsset(path, this.assetBytes(path, written.get(path)))));
        }
        const {prefabs, splashFiles} = manifest;
        return {prefabs, files, ...splashFiles === undefined ? {} : {splashFiles}};
    }

    private assetBytes(path: string, writtenOrNone: Uint8Array | undefined): Uint8Array<ArrayBuffer> {
        const {fileSystem} = this.options, place = join(this.project.folder, path);
        if (projectRelativePath(path) !== path || !(writtenOrNone !== undefined || fileSystem.isFile(place))) throw new CliError(`The game loads ${path}, which is not a file of the project.`);
        return writtenOrNone?.slice() ?? fileSystem.readBytes(place);
    }

    private async addedAsset(listed: AssetManifestFile, bytes: Uint8Array<ArrayBuffer>): Promise<AssetManifestFile> {
        const file = {...listed, size: bytes.length}, parts = isWorthCompressing(file.path, file.size) ? gzipPartsIfWorthIt(await compressedBytes(bytes, "gzip"), file.size) : undefined;
        if (parts === undefined) {
            this.addProjectFile(file.path, bytes);
            return file;
        }
        parts.forEach((part, index) => this.addProjectFile(gzipPartPath(file.path, index), part.slice()));
        return {...file, gzipParts: parts.map(part => part.length)};
    }

    private async addHomeScreenApp(): Promise<void> {
        const {folder, slug} = this.project, {name, orientation} = this.manifest;
        this.add(HOME_SCREEN_MANIFEST_FILE, homeScreenManifestText({slug, name, orientation}));
        for (const {file, image: {sizePx, rgba}} of homeScreenIconFiles(folder, {fileSystem: this.options.fileSystem, inflate})) {
            await this.options.letOthersWork();
            this.add(file, await pngOf(sizePx, rgba));
        }
    }

    private async addAssetListAndPage(manifest: ProjectAssetManifest, page: string): Promise<void> {
        const versions: Record<string, string> = {};
        for (const path of [...this.site.keys()].sort()) versions[path] = await this.versionOf(path);
        this.add(PROJECT_ASSET_LIST, JSON.stringify({...manifest, versions}));
        const pageVersions: FileVersions = {...versions, [PROJECT_ASSET_LIST]: await this.versionOf(PROJECT_ASSET_LIST)};
        this.add(SITE_PAGE, versionedGamePage(this.project, page, pageVersions));
    }

    private async versionOf(path: string): Promise<string> {
        return (await projectFileVersionOf(this.site.get(path)!)).slice(0, FILE_VERSION_DIGITS);
    }

    private addProjectFile(path: string, bytes: Uint8Array<ArrayBuffer>): void {
        if (this.site.has(path) || FILES_WRITTEN_LAST.has(path)) throw new CliError(`${path} has the name of a file that the website needs for itself; rename it.`);
        this.site.set(path, bytes);
    }

    private add(path: string, contents: Uint8Array<ArrayBuffer> | string): void {
        this.site.set(path, typeof contents === "string" ? new TextEncoder().encode(contents) : contents);
    }
}
