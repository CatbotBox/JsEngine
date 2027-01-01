import {basename} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {AUDIO_SYSTEMS} from "../../engine/audio";
import {PHYSICS_SYSTEMS} from "../../engine/physics";
import {DEFAULT_GAME_SERVER_PORT} from "../../engine/project/projectTargets";
import {RENDER_BACKEND_KINDS} from "../../engine/rendering/renderBackend";
import {dataAssetText, sceneText} from "../../engine/testing/sceneDocuments";
import {editorWorkerMainFile, GENERATED_GAME_FILE, HOSTED_SERVER_MAIN_FILE, SERVER_MAIN_FILE, TERMINAL_MAIN_FILE, WEB_PAGE_BOOTSTRAP_FILE, webPageMainFile, webWorkerMainFile} from "../projectLayout";
import {sourceOf, withProject} from "../testing/projectFixture";
import type {ProjectFiles} from "../testing/projectFixture";
import {GAME_GENERATED_HEADER, GAME_GENERATOR} from "./gameModule";
import type {GeneratorOutput, ProjectGenerator} from "./generatedHeader";
import type {HostFeatureMain} from "./hostFeatureMains";
import {MAINS_GENERATED_HEADER, MAINS_GENERATOR, mainsOf} from "./mains";
import {backendTypeNames} from "./reachability";
import {otherBackendTypesEntryText} from "./schemas";

const EDITOR_GAME_SERVER = "editor/launch/gameServer";
const LINE_BREAK = "\r\n";
const OWN_ENTRY = "src/main.ts";
const PNG_FILE = "art/hero.png";
const HALF_OPACITY = 0.5;
const JPEG_FILE = "art/sky.JPG";

interface Generated {
    readonly slug: string;
    readonly output: GeneratorOutput;
}

function generateFixture(generator: ProjectGenerator, manifest: object, files: ProjectFiles = {}): Generated {
    return withProject(files, project => ({slug: basename(project.folder).toLowerCase(), output: generator.generate(project.sources())}), manifest);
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
        });
        const lines = linesOf(output, GENERATED_GAME_FILE);
        expect(lines[0]).toBe(GAME_GENERATED_HEADER);
        expectLine(lines, `import {startGame} from "@jsengine/engine/project";`);
        expectLine(lines, `import {generatedSchemas} from "./schemas";`);
        expectLine(lines, `    {type: "Tuning", path: "assets/tuning.asset.json"},`);
        expectLine(lines, `export const projectStartScene: string | undefined = "scenes/main.scene.json";`);
        expectLine(lines, `        systems: [...backendSystems, ...generatedSystems],`);
        expect(lines.filter(line => line.includes("backends/"))).toEqual([]);
    });

    test("a manifest without a start scene or resources starts nothing", () => {
        const lines = linesOf(generateFixture(GAME_GENERATOR, {name: "Empty"}).output, GENERATED_GAME_FILE);
        expectLine(lines, `export const projectResources: readonly ProjectResourceBinding[] = [];`);
        expectLine(lines, `export const projectStartScene: string | undefined = undefined;`);
    });

    test("registers the image decoders for the image files in the project folder, and none without images", () => {
        const withImages = linesOf(generateFixture(GAME_GENERATOR, {name: "Pictures"}, {[PNG_FILE]: "", [JPEG_FILE]: ""}).output, GENERATED_GAME_FILE);
        expectLine(withImages, `import {JPEG_IMAGE_DECODER, PNG_IMAGE_DECODER} from "@jsengine/engine/assets";`);
        expectLine(withImages, `export const projectImageDecoders: readonly ImageDecoderEntry[] = [PNG_IMAGE_DECODER, JPEG_IMAGE_DECODER];`);
        expectLine(withImages, `        imageDecoders: projectImageDecoders,`);
        const withoutImages = linesOf(generateFixture(GAME_GENERATOR, {name: "Words"}).output, GENERATED_GAME_FILE);
        expectLine(withoutImages, `export const projectImageDecoders: readonly ImageDecoderEntry[] = [];`);
        expect(withoutImages.some(line => line.includes("PNG_IMAGE_DECODER") || line.includes("JPEG_IMAGE_DECODER"))).toBe(false);
    });

    test("a splash in the manifest becomes a literal handed to startGame with the splash runtime, before the host's options so a host can turn it off", () => {
        const lines = linesOf(generateFixture(GAME_GENERATOR, {name: "Studio", splash: {image: PNG_FILE, text: "Studio", durationMs: 1500}}, {[PNG_FILE]: ""}).output, GENERATED_GAME_FILE);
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
});

describe("mains generator", () => {
    test("writes one main per render target and backend, each with the mains header, and no server main without the server target", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Game"});
        expect(output.sources.map(source => source.file)).toEqual(MAINS_GENERATOR.files.filter(file => file !== SERVER_MAIN_FILE && file !== HOSTED_SERVER_MAIN_FILE));
        expect(output.sources.every(source => source.source.startsWith(MAINS_GENERATED_HEADER + LINE_BREAK))).toBe(true);
    });

    test("a manifest with the server target also gets a server main that starts the game in the server role on its port, skipping every render backend's types", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Arena", targets: {web: {}, server: {port: 9000}}});
        expect(output.sources.map(source => source.file)).toEqual(MAINS_GENERATOR.files.filter(file => file !== HOSTED_SERVER_MAIN_FILE));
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
        expect(["SpriteCellPassSettings", "SpritePixelPassSettings", "GpuMeshPassSettings"].filter(name => !backendTypeNames().includes(name))).toEqual([]);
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
        const {slug, output} = generateFixture(MAINS_GENERATOR, {name: "Web Game"});
        expectLine(linesOf(output, WEB_PAGE_BOOTSTRAP_FILE), `loadRenderBackendScript({cells: "${slug}-cells.js", pixels: "${slug}-pixels.js", gpu: "${slug}-gpu.js"}, {defaultBackend: pageDefaultRenderBackend(document)});`);
        expectLine(linesOf(output, webPageMainFile("pixels")), `startWorldPage("${slug}-pixels.worker.js", "Web Game", pixelCanvasDisplayFromQuery, [KEEP_SCREEN_ON_PAGE_FEATURE]);`);
        const worker = linesOf(output, webWorkerMainFile("pixels"));
        expectLine(worker, `const PROJECT_DIRECTORY = ".";`);
        expectLine(worker, `    installPixelsBackend(world, presenter, generatedPixelsPasses);`);
        expectLine(worker, `    await runProjectInWorker(world, page, files, {directory: PROJECT_DIRECTORY, startProject, backendSystems: generatedPixelsSystems, hostSchemas: generatedPixelsSchemas});`);
    });

    test("the web target's backend and pixel scale from the manifest become the page defaults, and ?backend= / ?scale= still override them", () => {
        const {slug, output} = generateFixture(MAINS_GENERATOR, {name: "Tuned", targets: {web: {backend: "gpu", pixelScale: 3}, terminal: {}}});
        const bootstrap = linesOf(output, WEB_PAGE_BOOTSTRAP_FILE);
        expectLine(bootstrap, `loadRenderBackendScript({cells: "${slug}-cells.js", pixels: "${slug}-pixels.js", gpu: "${slug}-gpu.js"}, {defaultBackend: "gpu"});`);
        expect(bootstrap.some(line => line.includes("pageDefaultRenderBackend"))).toBe(false);
        expectLine(linesOf(output, webPageMainFile("pixels")), `startWorldPage("${slug}-pixels.worker.js", "Tuned", pixelCanvasDisplayScaledBy(3), [KEEP_SCREEN_ON_PAGE_FEATURE]);`);
        expectLine(linesOf(output, webPageMainFile("gpu")),
            `startWorldPage("${slug}-gpu.worker.js", "Tuned", gpuCanvasDisplayScaledBy(3), [KEEP_SCREEN_ON_PAGE_FEATURE], {workerUrl: "${slug}-pixels.worker.js", createDisplay: pixelCanvasDisplayScaledBy(3)});`);
        expectLine(linesOf(output, webPageMainFile("cells")), `startWorldPage("${slug}-cells.worker.js", "Tuned", cellCanvasDisplayFromQuery, [KEEP_SCREEN_ON_PAGE_FEATURE]);`);
    });

    test("a project that lets the screen sleep installs nothing to keep it on", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Sleepy", keepScreenOn: false});
        expect(sourceOf(output, webPageMainFile("pixels")).includes("KEEP_SCREEN_ON_PAGE_FEATURE")).toBe(false);
    });

    test("the project's orientation installs the page feature that holds it", () => {
        for (const [orientation, installed] of [["landscape", "[KEEP_SCREEN_ON_PAGE_FEATURE, LANDSCAPE_PAGE_FEATURE]"], ["portrait", "[KEEP_SCREEN_ON_PAGE_FEATURE, PORTRAIT_PAGE_FEATURE]"], ["any", "[KEEP_SCREEN_ON_PAGE_FEATURE]"]]) {
            const {slug, output} = generateFixture(MAINS_GENERATOR, {name: "Turned", orientation});
            expectLine(linesOf(output, webPageMainFile("pixels")), `startWorldPage("${slug}-pixels.worker.js", "Turned", pixelCanvasDisplayFromQuery, ${installed});`);
        }
    });

    test("another target's settings leave the web page defaults to the page", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Windowed", targets: {window: {backend: "gpu", pixelScale: 2}}});
        expect(sourceOf(output, WEB_PAGE_BOOTSTRAP_FILE).includes("{defaultBackend: pageDefaultRenderBackend(document)}")).toBe(true);
        expect(sourceOf(output, webPageMainFile("pixels")).includes(", pixelCanvasDisplayFromQuery, [KEEP_SCREEN_ON_PAGE_FEATURE]);")).toBe(true);
    });

    test("the gpu page falls back to the pixels worker and display when WebGPU fails at startup; other pages have no fallback", () => {
        const {slug, output} = generateFixture(MAINS_GENERATOR, {name: "Gpu Game"});
        const gpuPage = linesOf(output, webPageMainFile("gpu"));
        expectLine(gpuPage, `import {pixelCanvasDisplayFromQuery} from "@jsengine/hosts/web/pixels";`);
        expectLine(gpuPage, `startWorldPage("${slug}-gpu.worker.js", "Gpu Game", gpuCanvasDisplayFromQuery, [KEEP_SCREEN_ON_PAGE_FEATURE], {workerUrl: "${slug}-pixels.worker.js", createDisplay: pixelCanvasDisplayFromQuery});`);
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

    test("only the gpu game worker watches for a lost device, which it replaces while the world goes on", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Gpu Game"});
        const watching = RENDER_BACKEND_KINDS.flatMap(kind => [webWorkerMainFile(kind), editorWorkerMainFile(kind)]).filter(file => linesOf(output, file).includes("    recoverLostGpuDevice(world, page);"));
        expect(watching).toEqual([webWorkerMainFile("gpu")]);
    });

    test("each backend gets an editor main that hands the editor the entry's startProject, its system lists with the project's own systems apart and its installer with every standard pass", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Edited"});
        const cells = linesOf(output, editorWorkerMainFile("cells"));
        expectLine(cells, `runProjectEditorWorker(startProject, {shared: generatedSystems, backend: generatedCellsSystems, project: generatedProjectSystems, schemas: generatedSchemas}, async (world, page) => {`);
        expectLine(cells, `    const presenter = page.cellPresenter();`);
        expectLine(cells, `    installCellsBackend(world, presenter, CELLS_STANDARD_PASSES);`);
        expect(cells.some(line => line.includes("Pixels") || line.includes("Gpu"))).toBe(false);
        const gpu = linesOf(output, editorWorkerMainFile("gpu"));
        expectLine(gpu, `runProjectEditorWorker(startProject, {shared: generatedSystems, backend: generatedGpuSystems, project: generatedProjectSystems, schemas: generatedSchemas}, async (world, page, gameView) => {`);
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
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Own", entry: OWN_ENTRY}, {[OWN_ENTRY]: ""});
        const starting = output.sources.filter(source => source.source.includes("startProject"));
        expect(starting.length).toBeGreaterThan(0);
        expect(starting.every(source => source.source.includes(`import {startProject} from "../src/main";`))).toBe(true);
    });
});

describe("mains generator host features", () => {
    const CODE_FILE = "game.ts";
    const PREFAB_FILE = "prefabs/ship.prefab.json";
    const INPUT_MAP_FILE = "assets/input.asset.json";
    const TOUCH_CONTROLS_FILE = "assets/touchControls.asset.json";
    const HOSTED_PORT = 7788;
    const AUDIO_BINDING = {type: "AudioMixer", path: "assets/audio.asset.json"};
    const PAD_BINDING = {type: "InputMap", path: INPUT_MAP_FILE};
    const TOUCH_BINDING = {type: "TouchControls", path: TOUCH_CONTROLS_FILE};
    const BACKEND_INSTALL = /^ {4}install(Cells|Pixels|Gpu)Backend\(/;
    const NETWORK_INSTALL = {entryPoint: "hosts/terminal", name: "installNetworkClient"};
    const PAGE_MAINS = RENDER_BACKEND_KINDS.map(webPageMainFile);
    const GAME_WORKERS = RENDER_BACKEND_KINDS.map(webWorkerMainFile);
    const EDITOR_WORKERS = RENDER_BACKEND_KINDS.map(editorWorkerMainFile);
    const ALL_WORKERS = [...GAME_WORKERS, ...EDITOR_WORKERS];
    const CANVAS_WORKERS = ALL_WORKERS.filter(file => !file.includes("cells"));
    const HOST_COMMAND_LINES = [`import {installPageHostCommands} from "@jsengine/hosts/web/worker/hostCommands";`, "    installPageHostCommands(world, page);"];
    const UI_FONT_LINES = [`import {installDefaultUiFontText} from "@jsengine/engine/ui/font";`, "    installDefaultUiFontText(world);"];
    const FEATURE_NAMES = [
        "webAudioPageFeature", "GAMEPAD_PAGE_FEATURE", "TOUCH_CONTROLS_PAGE_FEATURE", "WINDOW_PAGE_FEATURE", "installPageHostCommands", "installNetworkClient", "installLaunchParameters",
        "installSaveData", "installDevicePixelRatio", "installDefaultUiFontText", "installUiFonts", "installLocalGameServer", "lanIpv4Addresses",
    ];

    function codeNaming(entryPoint: string, name: string): ProjectFiles {
        return {[CODE_FILE]: `import {${name}} from "@jsengine/engine/${entryPoint}";\nexport const USED = ${name};\n`};
    }

    function prefabNaming(component: string): ProjectFiles {
        return {[PREFAB_FILE]: sceneText({name: "ship", components: {[component]: {}}})};
    }

    function inputMapBinding(gamepadButtons: readonly string[]): ProjectFiles {
        return {[INPUT_MAP_FILE]: dataAssetText("InputMap", {actions: [{name: "jump", keys: ["Space"], chords: [], buttons: [], gamepadButtons: [...gamepadButtons], gamepadAxes: []}]})};
    }

    function mainsNaming(output: GeneratorOutput, name: string): Record<string, string[]> {
        const naming = output.sources.map(({file, source}) => [file, source.split(LINE_BREAK).filter(line => line.includes(name))] as const);
        return Object.fromEntries(naming.filter(([, lines]) => lines.length > 0));
    }

    function inEach(files: readonly string[], lines: readonly string[]): Record<string, string[]> {
        return Object.fromEntries(files.map(file => [file, [...lines]]));
    }

    function featuresNamedBy(output: GeneratorOutput): string[] {
        return FEATURE_NAMES.filter(name => Object.keys(mainsNaming(output, name)).length > 0);
    }

    function expectInstalledAfterBackend(output: GeneratorOutput, files: readonly string[], install: string): void {
        for (const file of files) {
            const lines = linesOf(output, file), backend = lines.findIndex(line => BACKEND_INSTALL.test(line));
            expect([file, backend >= 0 && lines.indexOf(install) > backend]).toEqual([file, true]);
        }
    }

    test("audio, a bound pad and touch controls add their page features in that order and install page host commands once in every worker", () => {
        const fields = {visibility: "Auto", leftStick: true, rightStick: false, buttons: [{button: "South", label: "A"}], opacity: HALF_OPACITY};
        const files = {...inputMapBinding(["South"]), [TOUCH_CONTROLS_FILE]: dataAssetText("TouchControls", fields)};
        const {slug, output} = generateFixture(MAINS_GENERATOR, {name: "Touched", resources: [AUDIO_BINDING, PAD_BINDING, TOUCH_BINDING]}, files);
        const page = linesOf(output, webPageMainFile("pixels"));
        expectLine(page, `import {webAudioPageFeature} from "@jsengine/hosts/web/audio";`);
        expectLine(page, `import {GAMEPAD_PAGE_FEATURE} from "@jsengine/hosts/web/gamepad";`);
        expectLine(page, `import {TOUCH_CONTROLS_PAGE_FEATURE} from "@jsengine/hosts/web/touchControls";`);
        expectLine(page, `startWorldPage("${slug}-pixels.worker.js", "Touched", pixelCanvasDisplayFromQuery, [webAudioPageFeature, GAMEPAD_PAGE_FEATURE, TOUCH_CONTROLS_PAGE_FEATURE, KEEP_SCREEN_ON_PAGE_FEATURE]);`);
        for (const feature of FEATURE_NAMES.slice(0, 3)) expect([feature, Object.keys(mainsNaming(output, feature)).sort()]).toEqual([feature, [...PAGE_MAINS].sort()]);
        expect(mainsNaming(output, "installPageHostCommands")).toEqual(inEach(ALL_WORKERS, HOST_COMMAND_LINES));
        expectInstalledAfterBackend(output, ALL_WORKERS, HOST_COMMAND_LINES[1]);
    });

    test("audio alone and a bound pad alone add only their own page feature and the page host commands", () => {
        expect(featuresNamedBy(generateFixture(MAINS_GENERATOR, {name: "Loud", resources: [AUDIO_BINDING]}).output)).toEqual(["webAudioPageFeature", "installPageHostCommands"]);
        expect(featuresNamedBy(generateFixture(MAINS_GENERATOR, {name: "Padded", resources: [PAD_BINDING]}, inputMapBinding(["South"])).output)).toEqual(["GAMEPAD_PAGE_FEATURE", "installPageHostCommands"]);
    });

    test("a project that reaches no host feature names none of them in any main", () => {
        const quiet: readonly (readonly [object, ProjectFiles])[] = [
            [{name: "Quiet"}, prefabNaming("LocalPosition")],
            [{name: "Keyboard", resources: [PAD_BINDING]}, inputMapBinding([])],
            [{name: "Unhosted"}, codeNaming("network", "LocalGameServer")],
            [{name: "Retro", uiFont: "pixel"}, prefabNaming("UiText")],
        ];
        for (const [manifest, files] of quiet) expect([manifest, featuresNamedBy(generateFixture(MAINS_GENERATOR, manifest, files).output)]).toEqual([manifest, []]);
    });

    test("NetworkClient in code or a Ghost prefab installs the network client after the backend in every worker and the terminal main", () => {
        for (const files of [codeNaming("network", "NetworkClient"), prefabNaming("Ghost")]) {
            const {output} = generateFixture(MAINS_GENERATOR, {name: "Online"}, files);
            expect(featuresNamedBy(output)).toEqual(["installNetworkClient"]);
            expect(mainsNaming(output, "installNetworkClient")).toEqual({
                ...inEach(ALL_WORKERS, [`import {installNetworkClient} from "@jsengine/hosts/web/worker/network";`, "    installNetworkClient(world, page);"]),
                [TERMINAL_MAIN_FILE]: [`import {installNetworkClient, runTerminalGame} from "@jsengine/hosts/terminal";`, "    installNetworkClient(world);"],
            });
            expectInstalledAfterBackend(output, ALL_WORKERS, "    installNetworkClient(world, page);");
            expectInstalledAfterBackend(output, [TERMINAL_MAIN_FILE], "    installNetworkClient(world);");
        }
    });

    test("LaunchParameters in code installs them from the page query in every worker and from the command line in the terminal main", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Launched"}, codeNaming("project", "LaunchParameters"));
        expect(featuresNamedBy(output)).toEqual(["installLaunchParameters"]);
        expect(mainsNaming(output, "installLaunchParameters")).toEqual({
            ...inEach(ALL_WORKERS, [`import {installLaunchParameters} from "@jsengine/hosts/web/worker/launchParameters";`, "    installLaunchParameters(world, page);"]),
            [TERMINAL_MAIN_FILE]: [`import {installLaunchParameters} from "@jsengine/hosts/terminal/launchParameters";`, "    installLaunchParameters(world);"],
        });
        expectInstalledAfterBackend(output, ALL_WORKERS, "    installLaunchParameters(world, page);");
        expectInstalledAfterBackend(output, [TERMINAL_MAIN_FILE], "    installLaunchParameters(world);");
    });

    test("SaveData in code awaits its store with the game's name before starting, in every game main but no editor main", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Saved Game"}, codeNaming("saveData", "SaveData"));
        const install = `    await installSaveData(world, "Saved Game");`;
        expect(featuresNamedBy(output)).toEqual(["installSaveData"]);
        expect(mainsNaming(output, "installSaveData")).toEqual({
            ...inEach(GAME_WORKERS, [`import {installSaveData} from "@jsengine/hosts/web/worker/saveData";`, install]),
            [TERMINAL_MAIN_FILE]: [`import {installSaveData} from "@jsengine/hosts/terminal/saveData";`, install],
        });
        expectInstalledAfterBackend(output, [...GAME_WORKERS, TERMINAL_MAIN_FILE], install);
        for (const file of GAME_WORKERS) {
            const lines = linesOf(output, file);
            expect(lines.indexOf(install) < lines.findIndex(line => line.includes("await runProjectInWorker("))).toBe(true);
        }
    });

    test("the helpers that save for a game bring its store as SaveData itself does", () => {
        for (const [entryPoint, name] of [["saveData", "saveDataOf"], ["gameSettings", "useGameSettings"]] as const) {
            const {output} = generateFixture(MAINS_GENERATOR, {name: "Saved Game"}, codeNaming(entryPoint, name));
            expect(Object.keys(mainsNaming(output, "installSaveData")).sort()).toEqual([...GAME_WORKERS, TERMINAL_MAIN_FILE].sort());
        }
    });

    test("DevicePixelRatio in code shows pixels and gpu at one device pixel per framebuffer pixel and installs the ratio in every game worker, but no editor worker", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Dense", targets: {web: {pixelScale: 3}}}, codeNaming("rendering", "DevicePixelRatio"));
        const displays = {cells: "cellCanvasDisplayFromQuery", pixels: "pixelCanvasDisplayAtDevicePixels", gpu: "gpuCanvasDisplayAtDevicePixels"};
        for (const kind of RENDER_BACKEND_KINDS) expect(sourceOf(output, webPageMainFile(kind)).includes(`, ${displays[kind]}`)).toBe(true);
        expect(mainsNaming(output, "installDevicePixelRatio")).toEqual(inEach(GAME_WORKERS, [`import {installDevicePixelRatio} from "@jsengine/hosts/web/worker/devicePixelRatio";`, "    installDevicePixelRatio(world, page);"]));
        expectInstalledAfterBackend(output, GAME_WORKERS, "    installDevicePixelRatio(world, page);");
    });

    test("a UI node in data or code, or a splash, installs the default UI font in the pixels and gpu workers, game and editor, and nowhere else", () => {
        const reaching: readonly (readonly [object, ProjectFiles])[] = [
            [{name: "Labelled"}, prefabNaming("UiText")],
            [{name: "Coded"}, codeNaming("ui", "UiText")],
            [{name: "Credited", splash: true}, {}],
            [{name: "Modern", uiFont: "system"}, prefabNaming("UiText")],
        ];
        for (const [manifest, files] of reaching) {
            const {output} = generateFixture(MAINS_GENERATOR, manifest, files);
            expect([manifest, mainsNaming(output, "installDefaultUiFontText")]).toEqual([manifest, inEach(CANVAS_WORKERS, UI_FONT_LINES)]);
            expectInstalledAfterBackend(output, CANVAS_WORKERS, UI_FONT_LINES[1]);
        }
    });

    test("a bound UiFonts asset installs its fonts in the pixels and gpu workers, not in a terminal, a cells page or a project that keeps the pixel font", () => {
        const resources = [{type: "UiFonts", path: "assets/fonts.asset.json"}];
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Typeset", resources});
        expect(featuresNamedBy(output)).toEqual(["installUiFonts"]);
        expect(mainsNaming(output, "installUiFonts")).toEqual(inEach(CANVAS_WORKERS, [`import {installUiFonts} from "@jsengine/engine/ui/font";`, "    installUiFonts(world);"]));
        expect(featuresNamedBy(generateFixture(MAINS_GENERATOR, {name: "Retro", uiFont: "pixel", resources}).output)).toEqual([]);
    });

    test("LocalGameServer in code of a project with a server target is installed in the terminal main, starting the project with server roles, and in the workers with its port", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Hosted", targets: {server: {port: HOSTED_PORT}}}, codeNaming("network", "LocalGameServer"));
        const terminal = linesOf(output, TERMINAL_MAIN_FILE);
        expectLine(terminal, `import {NetworkRoles} from "@jsengine/engine/core";`);
        expectLine(terminal, `import type {SchemaEntry} from "@jsengine/engine/scene";`);
        expectLine(terminal, `import {runTerminalGame} from "@jsengine/hosts/terminal";`);
        expectLine(terminal, `const SERVER_HOST_SCHEMAS: readonly SchemaEntry[] = [${otherBackendTypesEntryText(backendTypeNames())}];`);
        expect(mainsNaming(output, "installLocalGameServer")).toEqual({...inEach(GAME_WORKERS, [
            `import {installLocalGameServer} from "@jsengine/hosts/web/worker/localGameServer";`,
            `    await installLocalGameServer(world, {defaultPort: ${HOSTED_PORT}});`,
        ]), [TERMINAL_MAIN_FILE]: [
            `import {installLocalGameServer, lanIpv4Addresses} from "@jsengine/hosts/server";`,
            `    installLocalGameServer(world, {defaultPort: ${HOSTED_PORT}, lanAddresses: lanIpv4Addresses}, `
                + "serverWorld => startProject(serverWorld, {directory: PROJECT_DIRECTORY, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS}));",
        ]});
    });

    test("LocalGameServer in a project with a server target hosts from the editor's Play too", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Hosted", targets: {server: {port: HOSTED_PORT}}}, codeNaming("network", "LocalGameServer"));
        const install = `    installEditorGameServer(world, {defaultPort: ${HOSTED_PORT}});`;
        expect(mainsNaming(output, "installEditorGameServer")).toEqual(inEach(EDITOR_WORKERS, [`import {installEditorGameServer} from "@jsengine/${EDITOR_GAME_SERVER}";`, install]));
        expectInstalledAfterBackend(output, EDITOR_WORKERS, install);
    });

    test("a game that hosts also gets a server main for its window, told its folder by the window", () => {
        const {output} = generateFixture(MAINS_GENERATOR, {name: "Hosted", targets: {server: {port: HOSTED_PORT}}}, codeNaming("network", "LocalGameServer"));
        expect(output.sources.map(source => source.file)).toEqual(MAINS_GENERATOR.files);
        const main = linesOf(output, HOSTED_SERVER_MAIN_FILE);
        expectLine(main, `import {lanIpv4Addresses, runHostedGameServer} from "@jsengine/hosts/server";`);
        expectLine(main, `import {nodePlatform} from "@jsengine/hosts/terminal";`);
        expectLine(main, "runHostedGameServer(nodePlatform(), {lanAddresses: lanIpv4Addresses}, "
            + "(world, directory) => startProject(world, {directory, networkRoles: NetworkRoles.Server, hostSchemas: SERVER_HOST_SCHEMAS}));");
        expect(main.some(line => line.includes("__dirname"))).toBe(false);
    });

    test("a game that only uses the shared co-op menu gets a local game server and a save store, the server only with a server target", () => {
        const menu = prefabNaming("CoopMenuPlace"), installsOf = (targets: object): string[] => Object.keys(mainsNaming(generateFixture(MAINS_GENERATOR, {name: "Together", targets}, menu).output, "installLocalGameServer("));
        expect(installsOf({server: {port: HOSTED_PORT}}).sort()).toEqual([...GAME_WORKERS, TERMINAL_MAIN_FILE].sort());
        expect(installsOf({terminal: {}})).toEqual([]);
        expect(Object.keys(mainsNaming(generateFixture(MAINS_GENERATOR, {name: "Together"}, menu).output, "installSaveData")).sort()).toEqual([...GAME_WORKERS, TERMINAL_MAIN_FILE].sort());
    });

    test("installs shared by several features run once, and those of unreachable features not at all", () => {
        const table: readonly HostFeatureMain[] = [
            {name: "network", systemLists: [AUDIO_SYSTEMS], terminal: NETWORK_INSTALL, worker: NETWORK_INSTALL},
            {name: "network again", systemLists: [AUDIO_SYSTEMS], terminal: NETWORK_INSTALL},
            {name: "unreachable", systemLists: [PHYSICS_SYSTEMS], terminal: {entryPoint: "hosts/terminal", name: "installPhysicsHost"}},
        ];
        const {output} = generateFixture({...MAINS_GENERATOR, generate: sources => mainsOf(sources, table)}, {name: "Loud", resources: [AUDIO_BINDING]});
        expect(mainsNaming(output, "installNetworkClient")[TERMINAL_MAIN_FILE]).toEqual([`import {installNetworkClient, runTerminalGame} from "@jsengine/hosts/terminal";`, "    installNetworkClient(world);"]);
        expect(mainsNaming(output, "installPhysicsHost")).toEqual({});
    });
});
