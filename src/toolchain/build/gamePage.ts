import {join, posix} from "path";
import {isWebInstallable, targetSettingsOf} from "../../engine/project/projectTargets";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {FileVersions} from "../../hosts/web/fileVersions";
import {projectAssetManifestPath} from "../../hosts/web/projectAssetManifest";
import {CliError} from "../cliArguments";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import type {ToolchainFileSystem} from "../files/toolchainFileSystem";
import {displayPath, readProjectManifest} from "../project";
import {PROJECT_WEB_PAGE_FILE, WEB_PROJECT_DIRECTORY, webBundleFile, webPageBootstrapBundle, webPageBundle, webWorkerBundle} from "../projectLayout";
import {SOURCE_ROOT} from "../repoPaths";
import {withHomeScreenHead} from "./homeScreenPage";
import {pageReferencesOf} from "./pageReferences";
import {projectPageHtml, withAutostartHead} from "./projectPage";
import {pageWithFileVersions} from "./siteFileVersions";

export interface SiteProject {
    readonly folder: string;
    readonly slug: string;
}

export const WEB_HOST_FOLDER = join(SOURCE_ROOT, "hosts", "web");
export const SITE_PAGE = "index.html";
export const ISOLATION_SCRIPT = "coi-serviceworker.js";
export const PAGE_STYLESHEET = "demo.css";
export const FAVICON_FILE = "favicon.ico";
export const HOST_HEADERS_FILE = "_headers";
export const GITHUB_PAGES_NO_JEKYLL = ".nojekyll";
export const ROOT_STATIC_FILES: readonly string[] = [HOST_HEADERS_FILE];
export const PROJECT_STATIC_FILES: readonly string[] = [PAGE_STYLESHEET, ISOLATION_SCRIPT];
export const PROJECT_ASSET_LIST = projectAssetManifestPath(WEB_PROJECT_DIRECTORY);
export const FILES_WRITTEN_LAST: ReadonlySet<string> = new Set([PROJECT_ASSET_LIST, SITE_PAGE]);

export const HomeScreen = {
    Offered: "offered",
    Absent: "absent",
} as const;

export type HomeScreen = typeof HomeScreen[keyof typeof HomeScreen];

const WEB_TARGET = "web";

export function homeScreenOnWeb(folder: string, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): HomeScreen {
    return isWebInstallable(readProjectManifest(folder, fileSystem).targets) ? HomeScreen.Offered : HomeScreen.Absent;
}

function generatedPageHtml({folder}: SiteProject, bootstrap: string, fileSystem: ToolchainFileSystem): string {
    const manifest = readProjectManifest(folder, fileSystem);
    return projectPageHtml({
        title: manifest.name,
        defaultBackend: targetSettingsOf(manifest.targets, WEB_TARGET).backend,
        script: bootstrap,
        stylesheet: PAGE_STYLESHEET,
        isolationScript: ISOLATION_SCRIPT,
        favicon: FAVICON_FILE,
    }, fileSystem);
}

export function gamePageOf(project: SiteProject, homeScreen: HomeScreen, fileSystem: ToolchainFileSystem = DISK_FILE_SYSTEM): string {
    const {folder, slug} = project, handWritten = join(folder, PROJECT_WEB_PAGE_FILE), bootstrap = webBundleFile(webPageBootstrapBundle(slug));
    const html = fileSystem.exists(handWritten) ? fileSystem.readText(handWritten) : generatedPageHtml(project, bootstrap, fileSystem);
    const startingHtml = withAutostartHead(html, displayPath(handWritten), fileSystem);
    const page = homeScreen === HomeScreen.Offered ? withHomeScreenHead(startingHtml, displayPath(handWritten), readProjectManifest(folder, fileSystem).name, fileSystem) : startingHtml;
    if (!pageReferencesOf(page, slug).includes(posix.join(slug, bootstrap))) {
        throw new CliError(`${displayPath(handWritten)} does not load ${bootstrap}, the script that starts the game; add <script type="module" src="${bootstrap}"></script>`);
    }
    return page;
}

export function versionedGamePage({folder, slug}: SiteProject, page: string, versions: FileVersions): string {
    const bundles = RENDER_BACKEND_KINDS.flatMap(backend => [webPageBundle(slug, backend), webWorkerBundle(slug, backend)]).map(webBundleFile);
    return pageWithFileVersions(page, {
        name: displayPath(join(folder, PROJECT_WEB_PAGE_FILE)),
        siteFolder: slug,
        bootstrap: webBundleFile(webPageBootstrapBundle(slug)),
        filesItAsksFor: [...bundles, PROJECT_ASSET_LIST],
    }, versions);
}
