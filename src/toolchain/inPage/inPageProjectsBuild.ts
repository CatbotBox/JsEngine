import {mkdirSync, readFileSync, writeFileSync} from "fs";
import {dirname, join} from "path";
import type {BunPlugin} from "bun";
import {IN_PAGE_PROJECTS_FOLDER, IN_PAGE_PROJECTS_MANIFEST_FILE} from "../../editor/project/inPageProjects";
import type {ExampleProject, ExampleProjectFile, InPageProjectsManifest} from "../../editor/project/inPageProjects";
import {FILE_VERSION_PARAMETER} from "../../hosts/web/fileVersions";
import {CliError} from "../cliArguments";
import {ENGINE_PACKAGES} from "../enginePackages";
import type {EnginePackage} from "../packageManifests";
import {fileVersionOf} from "../fileVersion";
import {displayPath} from "../project";
import {REPO_ROOT, repoRelative, slashed} from "../repoPaths";
import {readEngineSources} from "./engineSources";
import {exampleFilesDocument} from "./exampleFiles";
import {IN_PAGE_ENGINE_FILE} from "./inPageProjectFileNames";
import {projectFilePaths} from "./memoryProject";
import {prebuiltEngineCode} from "./prebuiltEngine";
import {websiteEngineParts} from "./websiteEngine";
import {websitePartsWith} from "./websiteParts";

interface ExampleSource extends ExampleProject {
    readonly folder: string;
}

const EXAMPLES: readonly ExampleSource[] = [
    {name: "first-game", title: "First game", description: "move a square and collect coins; the game of the first guide", folder: "docs/examples/first-game"},
    {name: "first-game-blueprints", title: "First game, with blueprints", description: "the same game made of blueprint graphs", folder: "docs/examples/first-game-blueprints"},
    {name: "marble", title: "Marble", description: "a whole 3D game: roll a marble through a maze", folder: "demo/marble"},
];

const SERVER_ENTRY = join(__dirname, "projectServer.worker.ts");
const SERVER_FILE = "projectServer.worker.js";
const ENGINE_SOURCES_FILE = "engineSources.json";
const WEBSITE_PARTS_FILE = "websiteParts.json";
const PAGE_REPO_ROOT = "/jsengine";
const PAGE_TOOLCHAIN_FOLDER = `${PAGE_REPO_ROOT}/src/toolchain`;
const ENGINE_PACKAGES_MODULE = /[\\/]toolchain[\\/]enginePackages\.ts$/;

function enginePackagesInPage(): readonly EnginePackage[] {
    return ENGINE_PACKAGES.map(enginePackage => ({...enginePackage, folder: `${PAGE_REPO_ROOT}/${repoRelative(enginePackage.folder)}`}));
}

const ENGINE_PACKAGES_WITHOUT_DISK: BunPlugin = {
    name: "jsengine-engine-packages-without-disk",
    setup(build) {
        build.onLoad({filter: ENGINE_PACKAGES_MODULE}, () => ({contents: `export const ENGINE_PACKAGES = ${JSON.stringify(enginePackagesInPage())};`, loader: "js"}));
    },
};

async function projectServerCode(): Promise<string> {
    const result = await Bun.build({
        entrypoints: [SERVER_ENTRY],
        target: "browser",
        format: "esm",
        minify: {whitespace: true, syntax: true, identifiers: false},
        define: {__dirname: JSON.stringify(PAGE_TOOLCHAIN_FOLDER), __filename: JSON.stringify(`${PAGE_TOOLCHAIN_FOLDER}/index.ts`)},
        throw: false,
        plugins: [ENGINE_PACKAGES_WITHOUT_DISK],
    });
    if (!result.success) throw new CliError("building the in-page project server failed:", result.logs.map(String));
    return await result.outputs[0].text();
}

class VersionedFiles {
    public readonly paths: string[] = [];

    public constructor(private readonly folder: string) {
    }

    public write(path: string, text: string): string {
        const target = join(this.folder, path);
        mkdirSync(dirname(target), {recursive: true});
        writeFileSync(target, text);
        this.paths.push(target);
        return `${path}?${FILE_VERSION_PARAMETER}=${fileVersionOf(Buffer.from(text))}`;
    }
}

function exampleFile({folder, ...example}: ExampleSource, files: VersionedFiles): ExampleProjectFile {
    const source = join(REPO_ROOT, folder);
    const contents = Object.fromEntries(projectFilePaths(source).map(path => [slashed(path), new Uint8Array(readFileSync(join(source, path)))]));
    return {...example, filesUrl: files.write(`examples/${example.name}.json`, JSON.stringify(exampleFilesDocument(contents)))};
}

export async function writeInPageProjects(siteFolder: string): Promise<readonly string[]> {
    const files = new VersionedFiles(join(siteFolder, IN_PAGE_PROJECTS_FOLDER));
    const manifest: InPageProjectsManifest = {
        serverUrl: files.write(SERVER_FILE, await projectServerCode()),
        engineUrl: files.write(IN_PAGE_ENGINE_FILE, await prebuiltEngineCode()),
        engineSourcesUrl: files.write(ENGINE_SOURCES_FILE, JSON.stringify(readEngineSources())),
        websitePartsUrl: files.write(WEBSITE_PARTS_FILE, JSON.stringify(websitePartsWith(await websiteEngineParts()))),
        examples: EXAMPLES.map(example => exampleFile(example, files)),
    };
    files.write(IN_PAGE_PROJECTS_MANIFEST_FILE, JSON.stringify(manifest));
    console.log(`the editor in ${displayPath(siteFolder)} can work without a project server`);
    return files.paths;
}
