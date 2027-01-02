import {FuseV1Options, FuseVersion, flipFuses} from "@electron/fuses";
import {packager} from "@electron/packager";
import {copyFileSync, cpSync, mkdirSync, readFileSync, rmSync, writeFileSync} from "fs";
import {join} from "path";
import {deflateRawSync} from "zlib";
import type {GameServerFiles, PackagedLaunch} from "../../editor/desktop";
import {fileSafeNameOf} from "../../engine/platform";
import {copyServerOnlyFiles} from "../build/serverOnlyFolders";
import {builtGameServerOf} from "../build/gameServerBuild";
import {APP_ICON_ICNS_FILE, APP_ICON_ICO_FILE, APP_ICON_PNG_FILE, bundleMainProcess, projectIconFilePath} from "../build/windowBuild";
import {readProjectManifest} from "../project";
import {projectSlug, slugOf} from "../projectLayout";
import {builtProjectSite} from "../projectSites";
import {RELEASE_DIRECTORY, repoRelative, REPO_ROOT, WEB_DIST, WINDOW_DIST} from "../repoPaths";
import {zipDirectory} from "./zipDirectory";

export interface WindowPackageOptions {
    readonly project: string;
    readonly page: string;
    readonly zip: boolean;
}

const STAGING = join(WINDOW_DIST, "app");
const STAGED_SITE_FOLDER = "web";
const STAGED_WINDOW_ICON_FILE = "icon.png";
const STAGED_GAME_SERVER_FILE = "game-server.js";
const SOURCE_MAP_EXTENSION = ".map";
const MACOS_LOCAL_NETWORK_TEXT = "NSLocalNetworkUsageDescription";
const PLATFORM = process.platform;
const ARCH = process.arch;
const WORD_SEPARATORS = / +/g;
const ZIP_EXTENSION = ".zip";

const ICON_FILES_BY_PLATFORM: Readonly<Partial<Record<NodeJS.Platform, string>>> = {
    win32: APP_ICON_ICO_FILE,
    darwin: APP_ICON_ICNS_FILE,
};

interface RootManifest {
    readonly version: string;
    readonly author: string;
}

interface Product {
    readonly title: string;
    readonly fileName: string;
    readonly slug: string;
    readonly executableName: string;
    readonly version: string;
    readonly author: string;
    readonly copyright: string;
}

function readJson<T>(path: string): T {
    return JSON.parse(readFileSync(path, "utf8")) as T;
}

function productFor(project: string): Product {
    const title = readProjectManifest(project).name;
    const {version, author} = readJson<RootManifest>(join(REPO_ROOT, "package.json"));
    const titleSlug = slugOf(title);
    const slug = titleSlug.length > 0 ? titleSlug : projectSlug(project);
    const titleFileName = fileSafeNameOf(title);
    const fileName = titleFileName.length > 0 ? titleFileName : slug;
    return {
        title,
        fileName,
        slug,
        executableName: PLATFORM === "linux" ? slug : fileName,
        version,
        author,
        copyright: `Copyright (c) ${new Date().getFullYear()} ${author}`,
    };
}

function iconPath(project: string): string {
    return projectIconFilePath(project, ICON_FILES_BY_PLATFORM[PLATFORM] ?? APP_ICON_PNG_FILE);
}

function fusedBinaryPath(packagedDirectory: string, product: Product): string {
    if (PLATFORM === "win32") return join(packagedDirectory, `${product.executableName}.exe`);
    if (PLATFORM === "darwin") return join(packagedDirectory, `${product.fileName}.app`);
    return join(packagedDirectory, product.executableName);
}

async function hardenExecutable(packagedDirectory: string, product: Product): Promise<void> {
    await flipFuses(fusedBinaryPath(packagedDirectory, product), {
        version: FuseVersion.V1,
        resetAdHocDarwinSignature: PLATFORM === "darwin" && ARCH === "arm64",
        [FuseV1Options.RunAsNode]: false,
        [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
        [FuseV1Options.EnableNodeCliInspectArguments]: false,
        [FuseV1Options.OnlyLoadAppFromAsar]: true,
    });
}

async function stageApp({project, page}: WindowPackageOptions, product: Product, gameServerOrNone: GameServerFiles | undefined): Promise<void> {
    const site = builtProjectSite(WEB_DIST, project);
    rmSync(STAGING, {recursive: true, force: true});
    mkdirSync(STAGING, {recursive: true});
    await bundleMainProcess(STAGING);
    const stagedSite = join(STAGED_SITE_FOLDER, projectSlug(project));
    if (gameServerOrNone !== undefined) {
        const stagedScript = join(STAGING, STAGED_GAME_SERVER_FILE);
        copyFileSync(gameServerOrNone.script, stagedScript);
        copyServerOnlyFiles(gameServerOrNone.script, stagedScript);
    }
    const launch: PackagedLaunch = {
        page,
        title: product.title,
        iconFile: STAGED_WINDOW_ICON_FILE,
        ...(gameServerOrNone === undefined ? {} : {gameServer: {script: STAGED_GAME_SERVER_FILE, dataDirectory: stagedSite}}),
    };
    writeFileSync(join(STAGING, "launch.json"), JSON.stringify(launch));
    writeFileSync(join(STAGING, "package.json"), JSON.stringify({
        name: product.slug,
        productName: product.fileName,
        version: product.version,
        author: product.author,
        main: "main.js",
    }, null, 2));
    copyFileSync(projectIconFilePath(project, APP_ICON_PNG_FILE), join(STAGING, STAGED_WINDOW_ICON_FILE));
    cpSync(site, join(STAGING, stagedSite), {recursive: true, filter: source => !source.endsWith(SOURCE_MAP_EXTENSION)});
}

function zipRelease(packagedDirectory: string, product: Product): string {
    const stem = `${product.fileName.replace(WORD_SEPARATORS, "-")}-${product.version}-${PLATFORM}-${ARCH}`;
    const zipPath = join(RELEASE_DIRECTORY, stem + ZIP_EXTENSION);
    zipDirectory(packagedDirectory, zipPath, stem, bytes => new Uint8Array(deflateRawSync(bytes)));
    return zipPath;
}

export function checkWindowPackageInputs(project: string): void {
    iconPath(project);
    projectIconFilePath(project, APP_ICON_PNG_FILE);
}

export async function packageWindow(options: WindowPackageOptions): Promise<void> {
    const product = productFor(options.project);
    const icon = iconPath(options.project), gameServerOrNone = builtGameServerOf(options.project);
    await stageApp(options, product, gameServerOrNone);
    const [output] = await packager({
        dir: STAGING,
        out: RELEASE_DIRECTORY,
        name: product.fileName,
        executableName: product.executableName,
        appVersion: product.version,
        appCopyright: product.copyright,
        icon,
        win32metadata: {
            CompanyName: product.author,
            FileDescription: product.title,
            ProductName: product.title,
            InternalName: product.executableName,
            OriginalFilename: `${product.executableName}.exe`,
        },
        ...(gameServerOrNone === undefined ? {} : {extendInfo: {[MACOS_LOCAL_NETWORK_TEXT]: `${product.title} plays with friends on your network.`}}),
        electronVersion: readJson<{version: string}>(join(REPO_ROOT, "node_modules", "electron", "package.json")).version,
        asar: true,
        prune: false,
        overwrite: true,
        quiet: true,
    });
    await hardenExecutable(output, product);
    console.log(`packaged ${options.page} as ${product.title} into ${repoRelative(output)}`);
    if (!options.zip) return;
    console.log(`zipped into ${repoRelative(zipRelease(output, product))}`);
}
