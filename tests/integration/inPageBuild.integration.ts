import {createHash} from "crypto";
import {existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {join, relative, resolve} from "path";
import {pathToFileURL} from "url";
import type {App} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import type {Input} from "../../src/engine/input";
import type {StartProject} from "../../src/engine/project";
import {errorText} from "../../src/engine/debugging/errorText";
import {RENDER_BACKEND_KINDS} from "../../src/engine/rendering/renderBackend";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import type {installCellsBackend} from "../../src/backends/cells";
import type {installPixelsBackend, PixelFrame, PixelPresenter} from "../../src/backends/pixels";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {bundleProjectCode} from "../../src/toolchain/build/bundleMetafile";
import {checkGeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import type {GeneratedFiles} from "../../src/toolchain/generate/generatedFiles";
import {IncrementalGenerator} from "../../src/toolchain/generate/incrementalGenerator";
import {browserEntryPoints} from "../../src/toolchain/inPage/browserEntryPoints";
import {readEngineSources} from "../../src/toolchain/inPage/engineSources";
import {projectHeldInMemory} from "../../src/toolchain/inPage/memoryProject";
import type {MemoryProject} from "../../src/toolchain/inPage/memoryProject";
import {engineAt, engineInParts} from "../../src/toolchain/inPage/linkedEngine";
import {LinkedFor, ModuleLinker} from "../../src/toolchain/inPage/moduleLinker";
import {prebuiltEngineCode} from "../../src/toolchain/inPage/prebuiltEngine";
import {prebuiltEngineExport} from "../../src/toolchain/inPage/prebuiltEngineExports";
import {websiteEngineParts} from "../../src/toolchain/inPage/websiteEngine";
import {editorWorkerMainFile, generatedBackendPassesExport, generatedBackendSchemasExport, generatedBackendSchemasFile, generatedBackendSystemsExport, generatedBackendSystemsFile, GENERATED_FOLDER} from "../../src/toolchain/projectLayout";
import {checkedProjectPaths, editorAppFolder} from "../../src/toolchain/projectSites";
import {repoRelative} from "../../src/toolchain/repoPaths";
import {editorWorkerDefines, featureDefines} from "../../src/toolchain/targets";
import {pendingWorkSettled, ScriptedInput} from "../support/demoFrameHashScripts";
import {DeterministicRuntime} from "../support/deterministicRuntime";
import {expect, finishTest, log, skippedWithoutProjectBuilds} from "../support/integrationReport";

type DrawnBackend = "cells" | "pixels";

interface BuiltGame {
    readonly App: typeof App;
    readonly Input: typeof Input;
    readonly installCellsBackend: typeof installCellsBackend;
    readonly installPixelsBackend: typeof installPixelsBackend;
    readonly startProject: StartProject;
    readonly lists: Readonly<Record<DrawnBackend, {readonly systems: never[], readonly passes: never[], readonly schemas: never[]}>>;
}

interface DrawnFrames {
    readonly frames: number;
    readonly differing: number;
    readonly sha1: string;
}

const ROOT = resolve(__dirname, "..", "..");
const DOCS_EXAMPLES: readonly string[] = ["docs/examples/first-game", "docs/examples/first-game-blueprints"];
const BACKENDS: readonly DrawnBackend[] = ["cells", "pixels"];
const BUILT_GAME_KEY = "jsengineBuiltGame";
const ENTRY_FILE = `${GENERATED_FOLDER}/inPageBuildCheck.ts`;
const ENTRY_NAMESPACE = "in-page-build-check";
const FRAME_MS = 1000 / 60;
const RANDOM_SEED = 20261116;
const TICKS = 360;
const TICKS_BETWEEN_KEYS = 15;
const TICKS_A_KEY_IS_HELD = 9;
const PLAYED_KEYS: readonly Key[] = [Key.Enter, Key.Right, Key.Space, Key.Down, Key.D, Key.Enter, Key.Left, Key.Up, Key.S, Key.Space];
const CELL_SIZE = {columns: 100, rows: 34};
const PIXEL_SIZE = {widthPx: 320, heightPx: 192};

if (skippedWithoutProjectBuilds()) process.exit(0);
process.chdir(ROOT);

const engineSources = readEngineSources();
const outputFolder = (mkdirSync(join(ROOT, "dist"), {recursive: true}), mkdtempSync(join(ROOT, "dist", "inPageBuild-")));
const websiteParts = await websiteEngineParts(), websiteEngine = engineInParts(websiteParts);
const engineFile = join(outputFolder, "engine.js");

function projectsToCheck(): string[] {
    return [...checkedProjectPaths().map(path => join(ROOT, path)).filter(folder => folder !== editorAppFolder()), ...DOCS_EXAMPLES.map(path => join(ROOT, path))];
}

function moduleSpecifier(file: string): string {
    return `./${file.slice(GENERATED_FOLDER.length + 1).replace(/\.ts$/, "")}`;
}

function entrySource(): string {
    const lines = [
        `import {App} from "@jsengine/engine/core";`,
        `import {Input} from "@jsengine/engine/input";`,
        `import {installCellsBackend} from "@jsengine/backends/cells";`,
        `import {installPixelsBackend} from "@jsengine/backends/pixels";`,
        `import {startProject} from "./game";`,
        ...BACKENDS.flatMap(backend => [
            `import {${generatedBackendPassesExport(backend)}, ${generatedBackendSystemsExport(backend)}} from "${moduleSpecifier(generatedBackendSystemsFile(backend))}";`,
            `import {${generatedBackendSchemasExport(backend)}} from "${moduleSpecifier(generatedBackendSchemasFile(backend))}";`,
        ]),
    ];
    const lists = BACKENDS.map(backend => `${backend}: {passes: ${generatedBackendPassesExport(backend)}, systems: ${generatedBackendSystemsExport(backend)}, schemas: ${generatedBackendSchemasExport(backend)}}`);
    return `${lines.join("\n")}\n(globalThis as Record<string, unknown>).${BUILT_GAME_KEY} = {App, Input, installCellsBackend, installPixelsBackend, startProject, lists: {${lists.join(", ")}}};\n`;
}

async function runBuiltGame(name: string, code: string): Promise<BuiltGame> {
    const file = join(outputFolder, name);
    writeFileSync(file, code);
    await import(pathToFileURL(file).href);
    return (globalThis as Record<string, unknown>)[BUILT_GAME_KEY] as BuiltGame;
}

async function builtByBundler(projectFolder: string): Promise<string> {
    const result = await bundleProjectCode(projectFolder, {
        entrypoints: [ENTRY_NAMESPACE],
        target: "browser",
        format: "esm",
        metafile: false,
        throw: false,
        define: editorWorkerDefines("web"),
        plugins: [{
            name: ENTRY_NAMESPACE,
            setup(build) {
                build.onResolve({filter: new RegExp(`^${ENTRY_NAMESPACE}$`)}, () => ({path: join(projectFolder, ENTRY_FILE), namespace: ENTRY_NAMESPACE}));
                build.onResolve({filter: /^\.\//, namespace: ENTRY_NAMESPACE}, ({path}) => ({path: join(projectFolder, GENERATED_FOLDER, `${path}.ts`)}));
                build.onLoad({filter: /.*/, namespace: ENTRY_NAMESPACE}, () => ({contents: entrySource(), loader: "ts"}));
            },
        }],
    });
    if (!result.success) throw new Error(result.logs.map(String).join("\n"));
    return await result.outputs[0].text();
}

function linked({fileSystem, folder}: MemoryProject, entryFile: string): string {
    const result = new ModuleLinker(fileSystem).link({projectFolder: folder, entry: join(folder, entryFile), engine: engineAt(pathToFileURL(engineFile).href, browserEntryPoints()), constants: editorWorkerDefines("web")});
    if (!result.ok) throw new Error(result.errors.join("\n"));
    return result.code;
}

function builtInPage(project: MemoryProject): string {
    project.fileSystem.writeText(join(project.folder, ENTRY_FILE), entrySource());
    return linked(project, ENTRY_FILE);
}

function builtAsWebsite({fileSystem, folder}: MemoryProject): string {
    const result = new ModuleLinker(fileSystem, LinkedFor.Website).link({projectFolder: folder, entry: join(folder, ENTRY_FILE), engine: websiteEngine, constants: featureDefines("web")});
    if (!result.ok) throw new Error(result.errors.join("\n"));
    return result.code;
}

function expectEditorWorkersLink(name: string, project: MemoryProject): void {
    const imported = RENDER_BACKEND_KINDS.map(backend => linked(project, editorWorkerMainFile(backend)).includes(prebuiltEngineExport(`backends/${backend}`)));
    expect(imported.every(Boolean), `${name}: the editor's game worker links for ${RENDER_BACKEND_KINDS.join(", ")}`);
}

function generatedTexts(folder: string, {files}: GeneratedFiles): Map<string, string> {
    return new Map(files.map(file => [relative(folder, file.path), file.source]));
}

function expectSameGeneratedFiles(name: string, projectFolder: string, {fileSystem, folder}: MemoryProject): void {
    const onDisk = generatedTexts(projectFolder, checkGeneratedFiles(projectFolder));
    const inMemory = generatedTexts(folder, new IncrementalGenerator(fileSystem).writeGeneratedFiles([folder])[0]);
    const differing = [...new Set([...onDisk.keys(), ...inMemory.keys()])].filter(file => onDisk.get(file) !== inMemory.get(file));
    expect(differing.length === 0, `${name}: all ${onDisk.size} generated files are the same both ways${differing.length === 0 ? "" : `, except ${differing.join(", ")}`}`);
}

class FrameHash {
    private readonly hash = createHash("sha1");
    private readonly seen = new Set<string>();
    private frames = 0;

    public add(frame: Uint8Array | string): void {
        const sha1 = createHash("sha1").update(frame).digest("hex");
        this.hash.update(sha1);
        this.seen.add(sha1);
        this.frames++;
    }

    public result(): DrawnFrames {
        return {frames: this.frames, differing: this.seen.size, sha1: this.hash.digest("hex")};
    }
}

function hashingPresenter(hash: FrameHash): PixelPresenter {
    let shown = new Uint8Array(0);
    return {
        size: () => PIXEL_SIZE,
        onResize: () => () => undefined,
        start: () => undefined,
        stop: () => undefined,
        present: ({rgba}: PixelFrame) => {
            shown = new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength).slice();
            hash.add(shown);
        },
        repeatPresentedFrame: () => hash.add(shown),
    };
}

async function drawnFrames(game: BuiltGame, projectFolder: string, backend: DrawnBackend): Promise<DrawnFrames> {
    const runtime = new DeterministicRuntime(), host = nodePlatform(), hash = new FrameHash(), terminal = new MemoryTerminal(CELL_SIZE);
    runtime.install(RANDOM_SEED);
    const platform = new MemoryPlatform({fileSource: host.files, inflate: host.inflate});
    const world = new game.App({platform}).createDebugWorld(), {systems, passes, schemas} = game.lists[backend];
    const keys = new ScriptedInput(world.resources.getOrCreate(game.Input));
    try {
        if (backend === "cells") game.installCellsBackend(world, new AnsiCellPresenter(terminal), passes);
        else game.installPixelsBackend(world, hashingPresenter(hash), passes);
        await game.startProject(world, {directory: repoRelative(projectFolder), hostSchemas: schemas, backendSystems: systems});
        for (let tick = 0; tick < TICKS; tick++) {
            const key = PLAYED_KEYS[Math.floor(tick / TICKS_BETWEEN_KEYS) % PLAYED_KEYS.length];
            if (tick % TICKS_BETWEEN_KEYS === 0) keys.press(key);
            if (tick % TICKS_BETWEEN_KEYS === TICKS_A_KEY_IS_HELD) keys.release(key);
            world.step(FRAME_MS);
            platform.advance(FRAME_MS);
            runtime.advance(FRAME_MS);
            if (backend === "cells") hash.add(terminal.text());
            terminal.clear();
            await pendingWorkSettled();
        }
    } finally {
        world.stop();
        runtime.restore();
    }
    return hash.result();
}

async function check(projectFolder: string): Promise<void> {
    const name = repoRelative(projectFolder), slug = name.replaceAll("/", "-"), inMemory = projectHeldInMemory(projectFolder, engineSources);
    expectSameGeneratedFiles(name, projectFolder, inMemory);
    expectEditorWorkersLink(name, inMemory);
    const bundled = await runBuiltGame(`${slug}.bundled.js`, await builtByBundler(projectFolder));
    const inPage = await runBuiltGame(`${slug}.linked.js`, builtInPage(inMemory));
    const website = await runBuiltGame(`${slug}.website.js`, builtAsWebsite(inMemory));
    expect(bundled.App !== inPage.App && bundled.App !== website.App, `${name}: each way runs its own engine`);
    for (const backend of BACKENDS) {
        const expected = await drawnFrames(bundled, projectFolder, backend), drawn = await drawnFrames(inPage, projectFolder, backend), exported = await drawnFrames(website, projectFolder, backend);
        expect(expected.differing > 1, `${name}: the game draws ${expected.differing} different frames on ${backend}`);
        expect(expected.sha1 === drawn.sha1 && expected.frames === drawn.frames, `${name}: all ${drawn.frames} frames on ${backend} are the same both ways`);
        expect(expected.sha1 === exported.sha1 && expected.frames === exported.frames, `${name}: and so are those of its website`);
    }
}

async function main(): Promise<void> {
    try {
        writeFileSync(engineFile, await prebuiltEngineCode());
        expect(websiteParts.alwaysRun.length === 0, `no part of the engine runs in a website that does not use it${websiteParts.alwaysRun.map(part => `: ${websiteParts.parts[part].code}`).join("")}`);
        for (const folder of projectsToCheck()) await check(folder).catch(error => expect(false, `${repoRelative(folder)}: ${errorText(error)}`));
    } finally {
        if (existsSync(outputFolder)) rmSync(outputFolder, {recursive: true, force: true});
    }
    log(`${RENDER_BACKEND_KINDS.length - BACKENDS.length} backend needs a graphics device, so its frames are not compared here`);
    finishTest("in-page build");
}

void main();
