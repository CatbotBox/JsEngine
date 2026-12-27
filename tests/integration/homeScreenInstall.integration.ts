import {existsSync, readFileSync, rmSync} from "fs";
import {join} from "path";
import {decodePng} from "../../src/engine/assets/image/png";
import {sceneText} from "../../src/engine/testing/sceneDocuments";
import {contentTypeOf} from "../../src/hosts/desktop";
import {nodePlatform} from "../../src/hosts/terminal";
import type {HomeScreenManifest} from "../../src/toolchain/build/homeScreenApp";
import {buildWebSite} from "../../src/toolchain/build/webBuild";
import {writeGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {projectSlug} from "../../src/toolchain/projectLayout";
import {webDistOf} from "../../src/toolchain/repoPaths";
import type {HostTarget} from "../../src/toolchain/targets";
import {ENGINE_KEEPING_PROGRAM_HOST, ProjectFixture} from "../../src/toolchain/testing/projectFixture";
import {expect, finishTest, skippedWithoutProjectBuilds, TestEnd} from "../support/integrationReport";

const PROD = false;
const PAGE = "index.html";
const MANIFEST_FILE = "app.webmanifest";
const ICON_FOLDER = "app-icons";
const TAKEN_ICON = `${ICON_FOLDER}/any-192.png`;
const MANIFEST_LINK = /<link rel="manifest" href="([^"]+)">/;
const TOUCH_ICON_LINK = /<link rel="apple-touch-icon" href="([^"]+)">/;
const TOUCH_ICON_SIZE = "180x180";
const PNG_TYPE = "image/png";
const MANIFEST_TYPE = "application/manifest+json; charset=utf-8";
const INSTALL_TEXT = /manifest|apple|web-app|viewport-fit/;
const NAME = "Rock & \"Roll\"";
const SCENE = {"scenes/main.scene.json": sceneText({name: "Page", components: {}})};

interface NamedIcon {
    readonly file: string;
    readonly size: string;
}

function gameNamed(manifest: object): ProjectFixture {
    return new ProjectFixture(SCENE, {name: NAME, startScene: "scenes/main.scene.json", ...manifest});
}

async function withBuiltSite(project: ProjectFixture, target: HostTarget, check: (siteFolder: string) => void): Promise<void> {
    const site = join(webDistOf(PROD), projectSlug(project.folder));
    try {
        writeGeneratedFiles(project.folder, ENGINE_KEEPING_PROGRAM_HOST);
        await buildWebSite({target, project: project.folder, prod: PROD, regenerate: false});
        check(site);
    } finally {
        rmSync(site, {recursive: true, force: true});
        project.dispose();
    }
}

function checkIcon(site: string, {file, size}: NamedIcon): void {
    const path = join(site, file);
    expect(existsSync(path), `${file} exists`);
    const {width, height} = decodePng(readFileSync(path), nodePlatform());
    expect(`${width}x${height}` === size, `${file} is a PNG of ${size} px (${width}x${height})`);
    expect(contentTypeOf(path) === PNG_TYPE, `${file} is served as ${PNG_TYPE}`);
}

function checkInstallable(site: string): void {
    const page = readFileSync(join(site, PAGE), "utf8");
    const manifestFile = MANIFEST_LINK.exec(page)?.[1] ?? "", touchIcon = TOUCH_ICON_LINK.exec(page)?.[1] ?? "";
    expect(manifestFile === MANIFEST_FILE && contentTypeOf(manifestFile) === MANIFEST_TYPE, `the page links ${MANIFEST_FILE}, served as ${MANIFEST_TYPE}`);
    const manifest = JSON.parse(readFileSync(join(site, manifestFile), "utf8")) as HomeScreenManifest;
    expect(manifest.name === NAME, `the manifest names the project (${manifest.name})`);
    expect(page.includes(`content="Rock &amp; &quot;Roll&quot;"`), "the page escapes the project's name");
    expect(manifest.icons.length > 0, "the manifest lists icons");
    for (const icon of [...manifest.icons.map(({src, sizes}) => ({file: src, size: sizes})), {file: touchIcon, size: TOUCH_ICON_SIZE}]) checkIcon(site, icon);
}

function checkNotInstallable(site: string, label: string): void {
    expect(!existsSync(join(site, MANIFEST_FILE)) && !existsSync(join(site, ICON_FOLDER)), `${label}: no manifest and no icons are written`);
    expect(!INSTALL_TEXT.test(readFileSync(join(site, PAGE), "utf8")), `${label}: the page has none of the home screen lines`);
}

async function failureOf(build: Promise<void>): Promise<string> {
    return build.then(() => "", (error: Error) => error.message);
}

function gameUsingTheIconPath(): ProjectFixture {
    const project = gameNamed({splash: {image: TAKEN_ICON}});
    project.write(TAKEN_ICON, "a picture of the game");
    return project;
}

async function main(): Promise<void> {
    if (skippedWithoutProjectBuilds()) return;
    await withBuiltSite(gameNamed({}), "web", checkInstallable);
    await withBuiltSite(gameNamed({targets: {web: {installable: false}}}), "web", site => checkNotInstallable(site, "installable false"));
    await withBuiltSite(gameNamed({}), "window", site => checkNotInstallable(site, "window target"));
    const failure = await failureOf(withBuiltSite(gameUsingTheIconPath(), "web", () => undefined));
    expect(failure.includes(`would overwrite`) && failure.includes(TAKEN_ICON), `a project file at an icon's path is refused (${failure})`);
    finishTest("home screen install", TestEnd.WhenIdle);
}

void main();
