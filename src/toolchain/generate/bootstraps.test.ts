import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {basename, dirname, join, resolve} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {DEFAULT_GAME_SERVER_PORT} from "../../engine/project/projectTargets";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import {editorWorkerMainFile, GENERATED_GAME_FILE, SERVER_MAIN_FILE, TERMINAL_MAIN_FILE, WEB_PAGE_BOOTSTRAP_FILE, webPageMainFile, webWorkerMainFile} from "../projectLayout";
import {GAME_GENERATED_HEADER, GAME_GENERATOR} from "./gameModule";
import type {GeneratedSource, GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import {MAINS_GENERATED_HEADER, MAINS_GENERATOR, mainsOf} from "./mains";
import type {HostFeatureMain} from "./hostFeatureMains";
import {AUDIO_SYSTEMS} from "../../engine/audio";
import {PHYSICS_SYSTEMS} from "../../engine/physics";
import {isInside, ProjectSources} from "./projectSources";
import {backendTypeNames} from "./reachability";
import {otherBackendTypesEntryText} from "./schemas";
import {linkEnginePackages} from "../enginePackageLinks";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const LINE_BREAK = "\r\n";
const INSIDE_REPO_FIXTURE_PREFIX = join(__dirname, "fixture-");
const OUTSIDE_REPO_FIXTURE_PREFIX = join(tmpdir(), "jsengine-bootstraps-");
const OWN_ENTRY = "src/main.ts";
const PNG_FILE = "art/hero.png";
const HALF_OPACITY = 0.5;
const JPEG_FILE = "art/sky.JPG";

type FixtureFiles = Readonly<Record<string, string>>;

interface Generated {
    readonly folder: string;
    readonly output: GeneratorOutput;
}

function generateFixture(generator: ProjectGenerator, manifest: object, folderPrefix = OUTSIDE_REPO_FIXTURE_PREFIX, files: FixtureFiles = {}): Generated {
    const folder = mkdtempSync(folderPrefix);
    try {
        if (!isInside(REPO_ROOT, folder)) linkEnginePackages(folder);
        for (const [path, text] of Object.entries({...files, [PROJECT_MANIFEST_FILE]: JSON.stringify(manifest)})) {
            const target = join(folder, path);
            mkdirSync(dirname(target), {recursive: true});
            writeFileSync(target, text);
        }
        return {folder, output: generator.generate(ProjectSources.read(folder, REPO_ROOT))};
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
}

function sourceOf(output: GeneratorOutput, file: string): string {
    const generated = output.sources.find((source: GeneratedSource) => source.file === file);
    if (generated === undefined) throw new Error(`the generator wrote no ${file}`);
    return generated.source;
}

function expectLine(lines: readonly string[], line: string): void {
    expect(lines.filter(each => each === line)).toEqual([line]);
}

function linesOf(output: GeneratorOutput, file: string): string[] {
    return sourceOf(output, file).split(LINE_BREAK);
}

describe("game bootstrap generator", () => {
    test("writes the manifest's start scene and resources as literals and starts them through startGame", () => {
        const {output} = generateFixture(GAME_GENERATOR, {
            name: "Game",
            startScene: "scenes/main.scene.json",
            resources: [{type: "Tuning", path: "assets/tuning.asset.json"}],
        }, INSIDE_REPO_FIXTURE_PREFIX);
        const lines = linesOf(output, GENERATED_GAME_FILE);
        expect(lines[0]).toBe(GAME_GENERATED_HEADER);
        expectLine(lines, `import {startGame} from "@jsengine/engine/project";`);
        expectLine(lines, `import {generatedSchemas} from "./schemas";`);
        expectLine(lines, `    {type: "Tuning", path: "assets/tuning.asset.json"},`);
        expectLine(lines, `export const projectStartScene: string | undefined = "scenes/main.scene.json";`);
        expectLine(lines, `        systems: [...backendSystems, ...generatedSystems],`);
    });

    test("a manifest without a start scene or resources starts nothing", () => {
        const lines = linesOf(generateFixture(GAME_GENERATOR, {name: "Empty"}).output, GENERATED_GAME_FILE);
        expectLine(lines, `export const projectResources: readonly ProjectResourceBinding[] = [];`);
        expectLine(lines, `export const projectStartScene: string | undefined = undefined;`);
    });

    test("a project outside the repo imports the engine through the alias, and the game registers no backend's schemas", () => {
        const source = sourceOf(generateFixture(GAME_GENERATOR, {name: "Outside"}).output, GENERATED_GAME_FILE);
        expect(source.includes(`import {startGame} from "@jsengine/engine/project";`)).toBe(true);
        expect(source.includes("backends/")).toBe(false);
    });

    test("registers the image decoders for the image files in the project folder, and none without images", () => {
        const withImages = linesOf(generateFixture(GAME_GENERATOR, {name: "Pictures"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[PNG_FILE]: "", [JPEG_FILE]: ""}).output, GENERATED_GAME_FILE);
        expectLine(withImages, `import {JPEG_IMAGE_DECODER, PNG_IMAGE_DECODER} from "@jsengine/engine/assets";`);
        expectLine(withImages, `export const projectImageDecoders: readonly ImageDecoderEntry[] = [PNG_IMAGE_DECODER, JPEG_IMAGE_DECODER];`);
        expectLine(withImages, `        imageDecoders: projectImageDecoders,`);
        const withoutImages = linesOf(generateFixture(GAME_GENERATOR, {name: "Words"}).output, GENERATED_GAME_FILE);
        expectLine(withoutImages, `export const projectImageDecoders: readonly ImageDecoderEntry[] = [];`);
        expect(withoutImages.some(line => line.includes("PNG_IMAGE_DECODER") || line.includes("JPEG_IMAGE_DECODER"))).toBe(false);
    });

    test("a splash in the manifest becomes a literal handed to startGame with the splash runtime, before the host's options so a host can turn it off", () => {
        const lines = linesOf(generateFixture(GAME_GENERATOR, {name: "Studio", splash: {image: PNG_FILE, text: "Studio", durationMs: 1500}}, OUTSIDE_REPO_FIXTURE_PREFIX, {[PNG_FILE]: ""}).output, GENERATED_GAME_FILE);
        expectLine(lines, `import type {ProjectHost, ProjectResourceBinding, ProjectSplash, StartedGame} from "@jsengine/engine/project";`);
        expectLine(lines, `export const projectSplash: ProjectSplash = {image: "${PNG_FILE}", text: "Studio", durationMs: 1500, skippable: true};`);
        expectLine(lines, `import {PNG_IMAGE_DECODER} from "@jsengine/engine/assets";`);
        expectLine(lines, `import {showProjectSplash, startGame} from "@jsengine/engine/project";`);
        expect(lines.indexOf(`        splash: {settings: projectSplash, show: showProjectSplash},`) + 1).toBe(lines.indexOf(`        ...host,`));
        const credit = linesOf(generateFixture(GAME_GENERATOR, {name: "Credited", splash: true}).output, GENERATED_GAME_FILE);
        expectLine(credit, `export const projectSplash: ProjectSplash = {durationMs: 2000, skippable: true};`);
    });

    test("a manifest without a splash, or with splash false, generates no splash", () => {
        for (const splash of [undefined, false]) {
            const source = sourceOf(generateFixture(GAME_GENERATOR, {name: "Plain", splash}).output, GENERATED_GAME_FILE);
            expect(source.includes("splash") || source.includes("Splash")).toBe(false);
        }
    });

    test("is deterministic", () => {
        const manifest = {name: "Game", startScene: "scenes/main.scene.json"};
        expect(sourceOf(generateFixture(GAME_GENERATOR, manifest).output, GENERATED_GAME_FILE))
            .toBe(sourceOf(generateFixture(GAME_GENERATOR, manifest).output, GENERATED_GAME_FILE));
    });
});

describe("mains generator", () => {
    test("writes one main per render target and backend, each with the mains header, and no server main without the server target", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Game"});
        expect(output.sources.map(source => source.file)).toEqual(MAINS_GENERATOR.files.filter(file => file !== SERVER_MAIN_FILE));
        expect(output.sources.every(source => source.source.startsWith(MAINS_GENERATED_HEADER + LINE_BREAK))).toBe(true);
    });

    test("a manifest with the server target also gets a server main that starts the game in the server role on its port", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Arena", targets: {web: {}, server: {port: 9000}}});
        expect(output.sources.map(source => source.file)).toEqual(MAINS_GENERATOR.files);
        expect(sourceOf(output, SERVER_MAIN_FILE).split(LINE_BREAK)).toEqual([
            MAINS_GENERATED_HEADER,
            `import {startProject} from "./game";`,
            `import {NetworkRoles} from "@jsengine/engine/core";`,
            `import type {SchemaEntry} from "@jsengine/engine/scene";`,
            `import {runGameServer} from "@jsengine/hosts/server";`,
            `import {nodePlatform} from "@jsengine/hosts/terminal";`,
            "",
            "const PROJECT_DIRECTORY = `${__dirname}/..`;",
            `const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [{kind: "otherBackendTypes", names: [${backendTypeNames().map(name => JSON.stringify(name)).join(", ")}]}];`,
            "",
            `void runGameServer(nodePlatform(), "Arena", {defaultPort: 9000}, world => startProject(world, {directory: PROJECT_DIRECTORY, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS}));`,
            "",
        ]);
    });

    test("the server main skips every render backend's types, so scenes with render settings load on a server", () => {
        const names = backendTypeNames();
        expect(names.includes("SpriteCellPassSettings") && names.includes("SpritePixelPassSettings") && names.includes("GpuMeshPassSettings")).toBe(true);
    });

    test("the server main listens on the default game server port when the server target names none", () => {
        const lines = linesOf(generateFixture(MAINS_GENERATOR, {name: "Arena", targets: {server: {}}}).output, SERVER_MAIN_FILE);
        expectLine(lines, `void runGameServer(nodePlatform(), "Arena", {defaultPort: ${DEFAULT_GAME_SERVER_PORT}}, world => startProject(world, {directory: PROJECT_DIRECTORY, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS}));`);
    });

    test("the terminal main installs the cells backend and starts the generated game from the project folder", () => {
        const lines = linesOf(generateFixture(MAINS_GENERATOR, {name: "Terminal Game"}).output, TERMINAL_MAIN_FILE);
        expectLine(lines, `import {startProject} from "./game";`);
        expectLine(lines, "const PROJECT_DIRECTORY = `${__dirname}/..`;");
        expectLine(lines, `runTerminalGame("Terminal Game", async (world, presenter) => {`);
        expectLine(lines, `import {generatedCellsPasses, generatedCellsSystems} from "./systems.cells";`);
        expectLine(lines, `import {generatedCellsSchemas} from "./schemas.cells";`);
        expectLine(lines, `    installCellsBackend(world, presenter, generatedCellsPasses);`);
        expectLine(lines, `    await startProject(world, {directory: PROJECT_DIRECTORY, backendSystems: generatedCellsSystems, hostSchemas: generatedCellsSchemas});`);
    });

    test("web mains name the bundles after the project folder and the worker reads the project files beside its bundle", () => {
        const {folder, output} = generateFixture(MAINS_GENERATOR, {name: "Web Game"});
        const slug = basename(folder).toLowerCase();
        expectLine(linesOf(output, WEB_PAGE_BOOTSTRAP_FILE), `loadRenderBackendScript({cells: "${slug}-cells.js", pixels: "${slug}-pixels.js", gpu: "${slug}-gpu.js"}, {defaultBackend: pageDefaultRenderBackend(document)});`);
        expectLine(linesOf(output, webPageMainFile("pixels")), `startWorldPage("${slug}-pixels.worker.js", "Web Game", pixelCanvasDisplayFromQuery);`);
        const worker = linesOf(output, webWorkerMainFile("pixels"));
        expectLine(worker, `const PROJECT_DIRECTORY = ".";`);
        expectLine(worker, `    installPixelsBackend(world, presenter, generatedPixelsPasses);`);
        expectLine(worker, `    await runProjectInWorker(world, page, files, {directory: PROJECT_DIRECTORY, startProject, backendSystems: generatedPixelsSystems, hostSchemas: generatedPixelsSchemas});`);
    });

    test("the web target's backend and pixel scale from the manifest become the page defaults, and ?backend= / ?scale= still override them", () => {
        const {folder, output} = generateFixture(MAINS_GENERATOR, {name: "Tuned", targets: {web: {backend: "gpu", pixelScale: 3}, terminal: {}}});
        const slug = basename(folder).toLowerCase();
        const bootstrap = linesOf(output, WEB_PAGE_BOOTSTRAP_FILE);
        expectLine(bootstrap, `loadRenderBackendScript({cells: "${slug}-cells.js", pixels: "${slug}-pixels.js", gpu: "${slug}-gpu.js"}, {defaultBackend: "gpu"});`);
        expect(bootstrap.some(line => line.includes("pageDefaultRenderBackend"))).toBe(false);
        expectLine(linesOf(output, webPageMainFile("pixels")), `startWorldPage("${slug}-pixels.worker.js", "Tuned", pixelCanvasDisplayScaledBy(3));`);
        expectLine(linesOf(output, webPageMainFile("gpu")),
            `startWorldPage("${slug}-gpu.worker.js", "Tuned", gpuCanvasDisplayScaledBy(3), [], {workerUrl: "${slug}-pixels.worker.js", createDisplay: pixelCanvasDisplayScaledBy(3)});`);
        expectLine(linesOf(output, webPageMainFile("cells")), `startWorldPage("${slug}-cells.worker.js", "Tuned", cellCanvasDisplayFromQuery);`);
    });

    test("another target's settings leave the web page defaults to the page", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Windowed", targets: {window: {backend: "gpu", pixelScale: 2}}});
        expect(sourceOf(output, WEB_PAGE_BOOTSTRAP_FILE).includes("{defaultBackend: pageDefaultRenderBackend(document)}")).toBe(true);
        expect(sourceOf(output, webPageMainFile("pixels")).includes(", pixelCanvasDisplayFromQuery);")).toBe(true);
    });

    test("the gpu page falls back to the pixels worker and display when WebGPU fails at startup; other pages have no fallback", () => {
        const {folder, output} = generateFixture(MAINS_GENERATOR, {name: "Gpu Game"});
        const slug = basename(folder).toLowerCase();
        const gpuPage = linesOf(output, webPageMainFile("gpu"));
        expectLine(gpuPage, `import {pixelCanvasDisplayFromQuery} from "@jsengine/hosts/web/pixels";`);
        expectLine(gpuPage, `startWorldPage("${slug}-gpu.worker.js", "Gpu Game", gpuCanvasDisplayFromQuery, [], {workerUrl: "${slug}-pixels.worker.js", createDisplay: pixelCanvasDisplayFromQuery});`);
        expect(sourceOf(output, webPageMainFile("pixels")).includes("workerUrl")).toBe(false);
        expect(sourceOf(output, webPageMainFile("cells")).includes("workerUrl")).toBe(false);
    });

    test("the gpu worker asks for the device before it creates the world", () => {
        const lines = linesOf(generateFixture(MAINS_GENERATOR, {name: "Gpu Game"}).output, webWorkerMainFile("gpu"));
        const device = lines.indexOf(`    const device = await requestGpuDevice(page);`);
        const world = lines.indexOf(`    const world = new App({platform: page.platform}).createDebugWorld();`);
        expect(device >= 0 && world > device).toBe(true);
        expectLine(lines, `    installGpuBackend(world, device, presenter, generatedGpuPasses);`);
    });

    test("each backend gets an editor main that hands the editor the entry's startProject, its system lists with the project's own systems apart and its installer with every standard pass", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Edited"});
        const cells = linesOf(output, editorWorkerMainFile("cells"));
        expectLine(cells, `runProjectEditorWorker(startProject, {shared: generatedSystems, backend: generatedCellsSystems, project: generatedProjectSystems}, async (world, page) => {`);
        expectLine(cells, `    const presenter = page.cellPresenter();`);
        expectLine(cells, `    installCellsBackend(world, presenter, CELLS_STANDARD_PASSES);`);
        expect(cells.some(line => line.includes("Pixels") || line.includes("Gpu"))).toBe(false);
        const gpu = linesOf(output, editorWorkerMainFile("gpu"));
        expectLine(gpu, `runProjectEditorWorker(startProject, {shared: generatedSystems, backend: generatedGpuSystems, project: generatedProjectSystems}, async (world, page, gameView) => {`);
        expectLine(gpu, `    const device = await requestGpuDevice(page, repeatedFrameSkipping);`);
        expectLine(gpu, `    const presenter = gameViewGpuPresenter(page, device, gameView);`);
        expectLine(gpu, `import {gpuCanvasPresenterFactory, installGpuBackend, repeatedFrameSkipping} from "@jsengine/backends/gpu";`);
        expectLine(gpu, `    installGpuBackend(world, device, presenter, GPU_STANDARD_PASSES);`);
        expectLine(gpu, `import {GPU_STANDARD_PASSES} from "@jsengine/backends/gpu/2d";`);
        expectLine(gpu, `    return {canvasPresenter: gpuCanvasPresenterFactory(device)};`);
        const pixels = linesOf(output, editorWorkerMainFile("pixels"));
        expectLine(pixels, `    installPixelsBackend(world, presenter, PIXELS_STANDARD_PASSES);`);
        expect([...cells, ...pixels].some(line => line.includes("canvasPresenter") || line.includes("gameView"))).toBe(false);
    });

    test("every main starts the manifest's own entry when it names one", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Own", entry: OWN_ENTRY}, OUTSIDE_REPO_FIXTURE_PREFIX, {[OWN_ENTRY]: ""});
        const starting = output.sources.filter(source => source.source.includes("startProject"));
        expect(starting.length).toBeGreaterThan(0);
        expect(starting.every(source => source.source.includes(`import {startProject} from "../src/main";`))).toBe(true);
    });
});

describe("mains generator host features", () => {
    const SLUG_PLACEHOLDER = "<slug>";
    const AUDIO_MANIFEST = {name: "Loud", resources: [{type: "AudioMixer", path: "assets/audio.asset.json"}]};
    const NETWORK_INSTALL = {entryPoint: "hosts/terminal", name: "installNetworkClient"};
    const INPUT_MAP_FILE = "assets/input.asset.json";
    const PAD_MANIFEST = {name: "Padded", resources: [{type: "InputMap", path: INPUT_MAP_FILE}]};
    const PAD_BUTTONS: readonly string[] = ["South"];
    const NO_PAD_BUTTONS: readonly string[] = [];
    const GAMEPAD_FEATURE_NAME = "GAMEPAD_PAGE_FEATURE";
    const GAMEPAD_ENTRY_POINT = "@jsengine/hosts/web/gamepad";
    const GAMEPAD_IMPORT = `import {${GAMEPAD_FEATURE_NAME}} from "${GAMEPAD_ENTRY_POINT}";`;
    const TOUCH_CONTROLS_FILE = "assets/touchControls.asset.json";
    const TOUCH_CONTROLS_FEATURE_NAME = "TOUCH_CONTROLS_PAGE_FEATURE";
    const TOUCH_CONTROLS_ENTRY_POINT = "@jsengine/hosts/web/touchControls";
    const TOUCH_MANIFEST = {name: "Touched", resources: [...PAD_MANIFEST.resources, {type: "TouchControls", path: TOUCH_CONTROLS_FILE}]};
    const START_WORLD_PAGE_CALL = "startWorldPage(";
    const NETWORK_INSTALL_NAME = "installNetworkClient";
    const NETWORK_WORKER_IMPORT = `import {${NETWORK_INSTALL_NAME}} from "@jsengine/hosts/web/worker/network";`;
    const CODE_FILE = "game.ts";
    const CODE_NAMING_NETWORK_CLIENT = `import {NetworkClient} from "@jsengine/engine/network";\nexport const CLIENT_RESOURCE = NetworkClient;\n`;
    const LAUNCH_PARAMETERS_INSTALLER = "installLaunchParameters";
    const CODE_NAMING_LAUNCH_PARAMETERS = `import {LaunchParameters} from "@jsengine/engine/project";\nexport const PARAMETERS_RESOURCE = LaunchParameters;\n`;
    const LOCAL_SERVER_INSTALLER = "installLocalGameServer";
    const CODE_NAMING_LOCAL_SERVER = `import {LocalGameServer} from "@jsengine/engine/network";\nexport const HOSTING_RESOURCE = LocalGameServer;\n`;
    const HOSTED_PORT = 7788;
    const SAVE_DATA_INSTALLER = "installSaveData";
    const CODE_NAMING_SAVE_DATA = `import {SaveData} from "@jsengine/engine/saveData";\nexport const SAVE_RESOURCE = SaveData;\n`;
    const GHOST_PREFAB_FILE = "prefabs/ship.prefab.json";
    const DEVICE_PIXEL_RATIO_INSTALLER = "installDevicePixelRatio";
    const CODE_NAMING_DEVICE_PIXEL_RATIO = `import {DevicePixelRatio} from "@jsengine/engine/rendering";
export const DENSITY_RESOURCE = DevicePixelRatio;
`;
    const DEVICE_PIXEL_DISPLAYS: Readonly<Partial<Record<RenderBackendKind, string>>> = {pixels: "pixelCanvasDisplayAtDevicePixels", gpu: "gpuCanvasDisplayAtDevicePixels"};
    const HOST_COMMANDS_INSTALLER = "installPageHostCommands";
    const HOST_COMMANDS_IMPORT = `import {${HOST_COMMANDS_INSTALLER}} from "@jsengine/hosts/web/worker/hostCommands";`;
    const HOST_COMMANDS_INSTALL = `    ${HOST_COMMANDS_INSTALLER}(world, page);`;
    const UI_PREFAB_FILE = "prefabs/hud.prefab.json";
    const CODE_NAMING_UI_TEXT = `import {UiText} from "@jsengine/engine/ui";\nexport const LABEL_COMPONENT = UiText;\n`;
    const UI_FONT_INSTALLER = "installDefaultUiFontText";
    const UI_FONT_IMPORT = `import {${UI_FONT_INSTALLER}} from "@jsengine/engine/ui/font";`;
    const UI_FONT_INSTALL = `    ${UI_FONT_INSTALLER}(world);`;
    const UI_FONT_BACKENDS: readonly RenderBackendKind[] = ["pixels", "gpu"];
    const TERMINAL_TABLE: readonly HostFeatureMain[] = [
        {name: "network", systemList: AUDIO_SYSTEMS, terminal: NETWORK_INSTALL, worker: NETWORK_INSTALL},
        {name: "network again", systemList: AUDIO_SYSTEMS, terminal: NETWORK_INSTALL},
        {name: "unreachable", systemList: PHYSICS_SYSTEMS, terminal: {entryPoint: "hosts/terminal", name: "installPhysicsHost"}},
    ];

    function padInputMapFiles(gamepadButtons: readonly string[]): FixtureFiles {
        const actions = [{name: "jump", keys: ["Space"], chords: [], buttons: [], gamepadButtons, gamepadAxes: []}];
        return {[INPUT_MAP_FILE]: JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "InputMap", fields: {actions}})};
    }

    function prefabNaming(...componentNames: readonly string[]): string {
        const components = Object.fromEntries(componentNames.map(name => [name, {}]));
        return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: 1, name: "ship", enabled: true, components}]});
    }

    function expectNetworkClientInstalled(output: GeneratorOutput): void {
        for (const file of RENDER_BACKEND_KINDS.flatMap(kind => [webWorkerMainFile(kind), editorWorkerMainFile(kind)])) {
            const lines = linesOf(output, file);
            expectLine(lines, NETWORK_WORKER_IMPORT);
            const installer = lines.findIndex(line => /^ {4}install(Cells|Pixels|Gpu)Backend\(/.test(line));
            expect(lines[installer + 1]).toBe(`    ${NETWORK_INSTALL_NAME}(world, page);`);
        }
        const terminal = linesOf(output, TERMINAL_MAIN_FILE);
        expectLine(terminal, `import {${NETWORK_INSTALL_NAME}, runTerminalGame} from "@jsengine/hosts/terminal";`);
        expect(terminal[terminal.indexOf(`    installCellsBackend(world, presenter, generatedCellsPasses);`) + 1]).toBe(`    ${NETWORK_INSTALL_NAME}(world);`);
        expect(RENDER_BACKEND_KINDS.some(kind => sourceOf(output, webPageMainFile(kind)).includes(NETWORK_INSTALL_NAME))).toBe(false);
    }

    function mainsWith(table: readonly HostFeatureMain[]): ProjectGenerator {
        return {...MAINS_GENERATOR, generate: sources => mainsOf(sources, table)};
    }

    test("a project that reaches audio passes the Web Audio feature to its pages and installs page host commands in both kinds of worker", () => {
        const {folder, output} = generateFixture(MAINS_GENERATOR, AUDIO_MANIFEST);
        const slug = basename(folder).toLowerCase();
        const page = linesOf(output, webPageMainFile("pixels"));
        expectLine(page, `import {webAudioPageFeature} from "@jsengine/hosts/web/audio";`);
        expectLine(page, `startWorldPage("${slug}-pixels.worker.js", "Loud", pixelCanvasDisplayFromQuery, [webAudioPageFeature]);`);
        for (const file of [webWorkerMainFile("cells"), editorWorkerMainFile("cells"), webWorkerMainFile("gpu"), editorWorkerMainFile("gpu")]) {
            const lines = linesOf(output, file);
            expectLine(lines, `import {installPageHostCommands} from "@jsengine/hosts/web/worker/hostCommands";`);
            const installer = lines.findIndex(line => /^ {4}install(Cells|Gpu)Backend\(/.test(line));
            expect(lines[installer + 1]).toBe(`    installPageHostCommands(world, page);`);
        }
        expect(sourceOf(output, TERMINAL_MAIN_FILE).includes("installPageHostCommands")).toBe(false);
    });

    test("a project whose InputMap binds a pad passes the gamepad feature to each web page main and to no other main", () => {
        const {output} = generateFixture(MAINS_GENERATOR, PAD_MANIFEST, OUTSIDE_REPO_FIXTURE_PREFIX, padInputMapFiles(PAD_BUTTONS));
        const pageFiles = RENDER_BACKEND_KINDS.map(webPageMainFile);
        for (const file of pageFiles) {
            const page = linesOf(output, file);
            expectLine(page, GAMEPAD_IMPORT);
            expect(page.filter(line => line.startsWith(START_WORLD_PAGE_CALL) && line.includes(", [GAMEPAD_PAGE_FEATURE]")).length).toBe(1);
        }
        expect(output.sources.filter(source => !pageFiles.includes(source.file) && source.source.includes(GAMEPAD_FEATURE_NAME)).map(source => source.file)).toEqual([]);
    });

    function touchControlsFiles(): FixtureFiles {
        const fields = {visibility: "Auto", leftStick: true, rightStick: false, buttons: [{button: "South", label: "A"}], opacity: HALF_OPACITY};
        return {...padInputMapFiles(PAD_BUTTONS), [TOUCH_CONTROLS_FILE]: JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "TouchControls", fields})};
    }

    test("a project with TouchControls passes the touch controls feature after the gamepad one to each web page main and to no other main", () => {
        const {folder, output} = generateFixture(MAINS_GENERATOR, TOUCH_MANIFEST, OUTSIDE_REPO_FIXTURE_PREFIX, touchControlsFiles());
        const slug = basename(folder).toLowerCase();
        const pageFiles = RENDER_BACKEND_KINDS.map(webPageMainFile);
        for (const file of pageFiles) expectLine(linesOf(output, file), `import {${TOUCH_CONTROLS_FEATURE_NAME}} from "${TOUCH_CONTROLS_ENTRY_POINT}";`);
        expectLine(linesOf(output, webPageMainFile("pixels")), `startWorldPage("${slug}-pixels.worker.js", "Touched", pixelCanvasDisplayFromQuery, [GAMEPAD_PAGE_FEATURE, TOUCH_CONTROLS_PAGE_FEATURE]);`);
        expect(output.sources.filter(source => !pageFiles.includes(source.file) && source.source.includes(TOUCH_CONTROLS_FEATURE_NAME)).map(source => source.file)).toEqual([]);
        for (const kind of RENDER_BACKEND_KINDS) expectLine(linesOf(output, webWorkerMainFile(kind)), HOST_COMMANDS_INSTALL);
    });

    test("a project binding pads without TouchControls gets no touch controls import or feature", () => {
        const {output} = generateFixture(MAINS_GENERATOR, PAD_MANIFEST, OUTSIDE_REPO_FIXTURE_PREFIX, padInputMapFiles(PAD_BUTTONS));
        expect(output.sources.filter(source => source.source.includes(TOUCH_CONTROLS_FEATURE_NAME) || source.source.includes(TOUCH_CONTROLS_ENTRY_POINT)).map(source => source.file)).toEqual([]);
    });

    test("a project whose InputMap binds no pad gets neither the gamepad import nor the feature", () => {
        const {output} = generateFixture(MAINS_GENERATOR, PAD_MANIFEST, OUTSIDE_REPO_FIXTURE_PREFIX, padInputMapFiles(NO_PAD_BUTTONS));
        expect(output.sources.filter(source => source.source.includes(GAMEPAD_FEATURE_NAME) || source.source.includes(GAMEPAD_ENTRY_POINT)).map(source => source.file)).toEqual([]);
        for (const kind of RENDER_BACKEND_KINDS) {
            expect(linesOf(output, webPageMainFile(kind)).some(line => line.startsWith(START_WORLD_PAGE_CALL) && line.endsWith(kind === "gpu" ? "FromQuery});" : "FromQuery);"))).toBe(true);
        }
    });

    test("a project that reaches audio and pads passes both page features in table order", () => {
        const manifest = {...PAD_MANIFEST, resources: [...AUDIO_MANIFEST.resources, ...PAD_MANIFEST.resources]};
        const {folder, output} = generateFixture(MAINS_GENERATOR, manifest, OUTSIDE_REPO_FIXTURE_PREFIX, padInputMapFiles(PAD_BUTTONS));
        const slug = basename(folder).toLowerCase();
        const page = linesOf(output, webPageMainFile("pixels"));
        expectLine(page, `import {webAudioPageFeature} from "@jsengine/hosts/web/audio";`);
        expectLine(page, GAMEPAD_IMPORT);
        expectLine(page, `startWorldPage("${slug}-pixels.worker.js", "Padded", pixelCanvasDisplayFromQuery, [webAudioPageFeature, GAMEPAD_PAGE_FEATURE]);`);
    });

    test("a project whose InputMap binds a pad installs page host commands in both kinds of worker and not in the terminal main", () => {
        const {output} = generateFixture(MAINS_GENERATOR, PAD_MANIFEST, OUTSIDE_REPO_FIXTURE_PREFIX, padInputMapFiles(PAD_BUTTONS));
        for (const kind of RENDER_BACKEND_KINDS) {
            for (const file of [webWorkerMainFile(kind), editorWorkerMainFile(kind)]) {
                const lines = linesOf(output, file);
                expectLine(lines, HOST_COMMANDS_IMPORT);
                expectLine(lines, HOST_COMMANDS_INSTALL);
            }
        }
        expect(sourceOf(output, TERMINAL_MAIN_FILE).includes(HOST_COMMANDS_INSTALLER)).toBe(false);
    });

    test("a project that reaches audio and pads imports and calls installPageHostCommands once in each worker main", () => {
        const manifest = {...PAD_MANIFEST, resources: [...AUDIO_MANIFEST.resources, ...PAD_MANIFEST.resources]};
        const {output} = generateFixture(MAINS_GENERATOR, manifest, OUTSIDE_REPO_FIXTURE_PREFIX, padInputMapFiles(PAD_BUTTONS));
        for (const kind of RENDER_BACKEND_KINDS) {
            for (const file of [webWorkerMainFile(kind), editorWorkerMainFile(kind)]) {
                const lines = linesOf(output, file);
                expect(lines.filter(line => line.includes(HOST_COMMANDS_INSTALLER))).toEqual([HOST_COMMANDS_IMPORT, HOST_COMMANDS_INSTALL]);
            }
        }
    });

    test("a project without host features generates the same mains as with no table, so only the header moved from v6", () => {
        const withTable = generateFixture(MAINS_GENERATOR, {name: "Quiet"});
        const withoutTable = generateFixture(mainsWith([]), {name: "Quiet"});
        const bodies = ({folder, output}: Generated) => output.sources.map(source => source.source.split(basename(folder).toLowerCase()).join(SLUG_PLACEHOLDER));
        expect(bodies(withTable)).toEqual(bodies(withoutTable));
        const withTableOutput = withTable.output;
        expect(withTableOutput.sources.some(source => source.source.includes("webAudioPageFeature") || source.source.includes("installPageHostCommands"))).toBe(false);
        expect(sourceOf(withTableOutput, webPageMainFile("cells")).includes(", cellCanvasDisplayFromQuery);")).toBe(true);
    });

    test("a project whose code names NetworkClient installs the network client after the backend in every worker main and in the terminal main", () => {
        expectNetworkClientInstalled(generateFixture(MAINS_GENERATOR, {name: "Online"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[CODE_FILE]: CODE_NAMING_NETWORK_CLIENT}).output);
    });

    test("a project with a Ghost prefab installs the network client in every worker main and in the terminal main", () => {
        expectNetworkClientInstalled(generateFixture(MAINS_GENERATOR, {name: "Ghosted"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[GHOST_PREFAB_FILE]: prefabNaming("LocalPosition", "Ghost")}).output);
    });

    test("a project whose code names LaunchParameters installs them after the backend from the page query in every worker main and from the command line in the terminal main, and nowhere else", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Launched"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[CODE_FILE]: CODE_NAMING_LAUNCH_PARAMETERS});
        const workerFiles = RENDER_BACKEND_KINDS.flatMap(kind => [webWorkerMainFile(kind), editorWorkerMainFile(kind)]);
        for (const file of workerFiles) {
            const lines = linesOf(output, file);
            expectLine(lines, `import {${LAUNCH_PARAMETERS_INSTALLER}} from "@jsengine/hosts/web/worker/launchParameters";`);
            const installer = lines.findIndex(line => /^ {4}install(Cells|Pixels|Gpu)Backend\(/.test(line));
            expect(lines[installer + 1]).toBe(`    ${LAUNCH_PARAMETERS_INSTALLER}(world, page);`);
        }
        const terminal = linesOf(output, TERMINAL_MAIN_FILE);
        expectLine(terminal, `import {${LAUNCH_PARAMETERS_INSTALLER}} from "@jsengine/hosts/terminal/launchParameters";`);
        expect(terminal[terminal.indexOf(`    installCellsBackend(world, presenter, generatedCellsPasses);`) + 1]).toBe(`    ${LAUNCH_PARAMETERS_INSTALLER}(world);`);
        const installingFiles = [...workerFiles, TERMINAL_MAIN_FILE];
        expect(output.sources.filter(source => !installingFiles.includes(source.file) && source.source.includes(LAUNCH_PARAMETERS_INSTALLER)).map(source => source.file)).toEqual([]);
    });

    test("a project whose code names SaveData awaits its store with the game's name before starting, in every game main but no editor main", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Saved Game"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[CODE_FILE]: CODE_NAMING_SAVE_DATA});
        for (const kind of RENDER_BACKEND_KINDS) {
            const lines = linesOf(output, webWorkerMainFile(kind));
            expectLine(lines, `import {${SAVE_DATA_INSTALLER}} from "@jsengine/hosts/web/worker/saveData";`);
            const install = lines.indexOf(`    await ${SAVE_DATA_INSTALLER}(world, "Saved Game");`);
            expect(install > lines.findIndex(line => /^ {4}install(Cells|Pixels|Gpu)Backend\(/.test(line))).toBe(true);
            expect(install < lines.findIndex(line => line.includes("await runProjectInWorker("))).toBe(true);
        }
        const terminal = linesOf(output, TERMINAL_MAIN_FILE);
        expectLine(terminal, `import {runTerminalGame} from "@jsengine/hosts/terminal";`);
        expectLine(terminal, `import {${SAVE_DATA_INSTALLER}} from "@jsengine/hosts/terminal/saveData";`);
        expect(terminal[terminal.indexOf(`    installCellsBackend(world, presenter, generatedCellsPasses);`) + 1]).toBe(`    await ${SAVE_DATA_INSTALLER}(world, "Saved Game");`);
        const editorFiles = RENDER_BACKEND_KINDS.map(editorWorkerMainFile);
        expect(output.sources.filter(source => editorFiles.includes(source.file) && source.source.includes(SAVE_DATA_INSTALLER)).map(source => source.file)).toEqual([]);
        expect(RENDER_BACKEND_KINDS.some(kind => sourceOf(output, webPageMainFile(kind)).includes(SAVE_DATA_INSTALLER))).toBe(false);
    });

    test("a project whose code names DevicePixelRatio shows pixels and gpu at one device pixel per framebuffer pixel and installs the ratio in every game worker, but no editor worker", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Dense", targets: {web: {pixelScale: 3}}}, OUTSIDE_REPO_FIXTURE_PREFIX, {[CODE_FILE]: CODE_NAMING_DEVICE_PIXEL_RATIO});
        for (const kind of RENDER_BACKEND_KINDS) {
            const page = sourceOf(output, webPageMainFile(kind)), display = DEVICE_PIXEL_DISPLAYS[kind];
            expect(page.includes(display === undefined ? "AtDevicePixels" : `, ${display}`)).toBe(display !== undefined);
            const lines = linesOf(output, webWorkerMainFile(kind));
            expectLine(lines, `import {${DEVICE_PIXEL_RATIO_INSTALLER}} from "@jsengine/hosts/web/worker/devicePixelRatio";`);
            expect(lines.indexOf(`    ${DEVICE_PIXEL_RATIO_INSTALLER}(world, page);`) > lines.findIndex(line => /^ {4}install(Cells|Pixels|Gpu)Backend\(/.test(line))).toBe(true);
            expect(sourceOf(output, editorWorkerMainFile(kind)).includes(DEVICE_PIXEL_RATIO_INSTALLER)).toBe(false);
        }
        expect(sourceOf(output, TERMINAL_MAIN_FILE).includes(DEVICE_PIXEL_RATIO_INSTALLER)).toBe(false);
    });

    test("a project that reaches a UI node installs the default UI font in the pixels and gpu workers, game and editor, and nowhere else", () => {
        const reachingUi: readonly FixtureFiles[] = [{[UI_PREFAB_FILE]: prefabNaming("UiText")}, {[CODE_FILE]: CODE_NAMING_UI_TEXT}];
        for (const files of reachingUi) {
            const {output} = generateFixture(MAINS_GENERATOR, {name: "Labelled"}, OUTSIDE_REPO_FIXTURE_PREFIX, files);
            const installingFiles = UI_FONT_BACKENDS.flatMap(kind => [webWorkerMainFile(kind), editorWorkerMainFile(kind)]);
            for (const file of installingFiles) {
                const lines = linesOf(output, file);
                expectLine(lines, UI_FONT_IMPORT);
                expect(lines.indexOf(UI_FONT_INSTALL) > lines.findIndex(line => /^ {4}install(Pixels|Gpu)Backend\(/.test(line))).toBe(true);
            }
            expect(output.sources.filter(source => !installingFiles.includes(source.file) && source.source.includes(UI_FONT_INSTALLER)).map(source => source.file)).toEqual([]);
        }
    });

    test("a project with a splash and no UI of its own installs the default UI font for the splash text", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Credited", splash: true}, OUTSIDE_REPO_FIXTURE_PREFIX, {[UI_PREFAB_FILE]: prefabNaming("LocalPosition")});
        for (const kind of UI_FONT_BACKENDS) expectLine(linesOf(output, webWorkerMainFile(kind)), UI_FONT_INSTALL);
    });

    test("a project without UI nodes, or one whose manifest keeps the pixel font, installs no UI font", () => {
        const withoutUi = generateFixture(MAINS_GENERATOR, {name: "Plain"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[UI_PREFAB_FILE]: prefabNaming("LocalPosition")}).output;
        const pixelFont = generateFixture(MAINS_GENERATOR, {name: "Retro", uiFont: "pixel"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[UI_PREFAB_FILE]: prefabNaming("UiText")}).output;
        for (const output of [withoutUi, pixelFont]) {
            expect(output.sources.filter(source => source.source.includes(UI_FONT_INSTALLER)).map(source => source.file)).toEqual([]);
        }
        const systemFont = generateFixture(MAINS_GENERATOR, {name: "Modern", uiFont: "system"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[UI_PREFAB_FILE]: prefabNaming("UiText")}).output;
        expectLine(linesOf(systemFont, webWorkerMainFile("pixels")), UI_FONT_INSTALL);
    });

    test("a project that never names SaveData gets no save data installer", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Unsaved"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[CODE_FILE]: CODE_NAMING_LAUNCH_PARAMETERS});
        expect(output.sources.filter(source => source.source.includes(SAVE_DATA_INSTALLER)).map(source => source.file)).toEqual([]);
    });

    test("a project that never names LaunchParameters gets no launch parameters installer", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Unlaunched"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[CODE_FILE]: CODE_NAMING_NETWORK_CLIENT});
        expect(output.sources.filter(source => source.source.includes(LAUNCH_PARAMETERS_INSTALLER)).map(source => source.file)).toEqual([]);
    });

    test("a project with a server target whose code names LocalGameServer installs it in the terminal main, starting the project with server roles", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Hosted", targets: {server: {port: HOSTED_PORT}}}, OUTSIDE_REPO_FIXTURE_PREFIX, {[CODE_FILE]: CODE_NAMING_LOCAL_SERVER});
        const terminal = linesOf(output, TERMINAL_MAIN_FILE);
        expectLine(terminal, `import {NetworkRoles} from "@jsengine/engine/core";`);
        expectLine(terminal, `import type {SchemaEntry} from "@jsengine/engine/scene";`);
        expectLine(terminal, `import {${LOCAL_SERVER_INSTALLER}} from "@jsengine/hosts/server";`);
        expectLine(terminal, `import {lanIpv4Addresses, runTerminalGame} from "@jsengine/hosts/terminal";`);
        expectLine(terminal, `const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [${otherBackendTypesEntryText(backendTypeNames())}];`);
        expectLine(terminal, `    ${LOCAL_SERVER_INSTALLER}(world, {defaultPort: ${HOSTED_PORT}, lanAddresses: lanIpv4Addresses}, `
            + "serverWorld => startProject(serverWorld, {directory: PROJECT_DIRECTORY, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS}));");
        expect(output.sources.filter(source => source.file !== TERMINAL_MAIN_FILE && source.source.includes(LOCAL_SERVER_INSTALLER)).map(source => source.file)).toEqual([]);
    });

    test("a project naming LocalGameServer without a server target installs no local server", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Unhosted"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[CODE_FILE]: CODE_NAMING_LOCAL_SERVER});
        expect(output.sources.filter(source => source.source.includes(LOCAL_SERVER_INSTALLER) || source.source.includes("lanIpv4Addresses")).map(source => source.file)).toEqual([]);
    });

    test("a project without networking installs no network client anywhere", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Offline"}, OUTSIDE_REPO_FIXTURE_PREFIX, {[GHOST_PREFAB_FILE]: prefabNaming("LocalPosition")});
        expect(output.sources.filter(source => source.source.includes(NETWORK_INSTALL_NAME)).map(source => source.file)).toEqual([]);
    });

    test("terminal installs of reachable entries follow the cells backend once per name, in table order", () => {
        const {output} = generateFixture(mainsWith(TERMINAL_TABLE), AUDIO_MANIFEST);
        const terminal = linesOf(output, TERMINAL_MAIN_FILE);
        expectLine(terminal, `import {installNetworkClient, runTerminalGame} from "@jsengine/hosts/terminal";`);
        const installer = terminal.indexOf(`    installCellsBackend(world, presenter, generatedCellsPasses);`);
        expect(terminal[installer + 1]).toBe(`    installNetworkClient(world);`);
        expect(terminal.filter(line => line.includes("installNetworkClient(world")).length).toBe(1);
        expect(terminal.some(line => line.includes("installPhysicsHost"))).toBe(false);
        expectLine(linesOf(output, webWorkerMainFile("pixels")), `    installNetworkClient(world, page);`);
        expect(sourceOf(output, webPageMainFile("pixels")).includes(", pixelCanvasDisplayFromQuery);")).toBe(true);
    });
});
