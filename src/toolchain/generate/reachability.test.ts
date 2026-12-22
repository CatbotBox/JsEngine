import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from "fs";
import {tmpdir} from "os";
import {dirname, join, resolve} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {AUDIO_SYSTEMS} from "../../engine/audio/audioSystems";
import {HostCommandPlaybackGroup} from "../../engine/hostCommands/hostCommandPlaybackGroup";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../engine/scene/dataAssetDocument";
import {GENERATED_SCHEMAS_FILE, GENERATED_SYSTEMS_FILE, generatedBackendSchemasFile, generatedBackendSystemsFile} from "../projectLayout";
import type {GeneratorOutput} from "./generatedHeader";
import {ProjectSources} from "./projectSources";
import {linkEnginePackages} from "../enginePackageLinks";
import {UNKNOWN_DATA_TYPE_WARNING, UNMATCHED_KEEP_WARNING} from "./reachability";
import {SCHEMAS_GENERATOR} from "./schemas";
import {SYSTEMS_GENERATOR} from "./systems";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const FIXTURE_PREFIX = join(tmpdir(), "jsengine-reachability-");
const SCENE_FILE = "scenes/main.scene.json";
const PREFAB_FILE = "prefabs/label.prefab.json";
const DATA_ASSET_FILE = "assets/random.asset.json";
const INPUT_MAP_FILE = "assets/input.asset.json";
const THEME_ASSET_FILE = "assets/uiButtonTheme.asset.json";
const CODE_FILE = "game.ts";
const KEY_ACTION = {name: "quit", keys: ["Escape"], chords: [], buttons: []};
const HALF_DEFLECTION = 0.5;

type FixtureFiles = Readonly<Record<string, string>>;

interface Generated {
    readonly schemas: GeneratorOutput;
    readonly systems: GeneratorOutput;
}

function sceneNaming(...componentNames: readonly string[]): string {
    const components = Object.fromEntries(componentNames.map(name => [name, {}]));
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [{id: 1, name: "thing", enabled: true, components}]});
}

function sceneWithResource(resourceName: string): string {
    return sceneWithResourceFields(resourceName, {});
}

function sceneWithResourceFields(resourceName: string, fields: object): string {
    return JSON.stringify({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: [], resources: {[resourceName]: fields}});
}

function dataAssetOf(type: string): string {
    return dataAssetWithFields(type, {});
}

function dataAssetWithFields(type: string, fields: object): string {
    return JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type, fields});
}

function generate(files: FixtureFiles, manifest: object = {name: "Reach"}): Generated {
    const folder = mkdtempSync(FIXTURE_PREFIX);
    try {
        linkEnginePackages(folder);
        for (const [path, text] of Object.entries({...files, [PROJECT_MANIFEST_FILE]: JSON.stringify(manifest)})) {
            mkdirSync(dirname(join(folder, path)), {recursive: true});
            writeFileSync(join(folder, path), text);
        }
        const sources = ProjectSources.read(folder, REPO_ROOT);
        return {schemas: SCHEMAS_GENERATOR.generate(sources), systems: SYSTEMS_GENERATOR.generate(sources)};
    } finally {
        rmSync(folder, {recursive: true, force: true});
    }
}

function sourceOf(output: GeneratorOutput, file: string): string {
    const generated = output.sources.find(source => source.file === file);
    if (generated === undefined) throw new Error(`no ${file} was generated`);
    return generated.source;
}

function listed(source: string, name: string): boolean {
    return source.split("\r\n").includes(`    ${name},`);
}

describe("reachable engine and backend schemas", () => {
    test("the schema list holds the engine types the project's files name, with the asset types their fields load", () => {
        const engine = sourceOf(generate({[SCENE_FILE]: sceneNaming("Camera", "Sprite")}).schemas, GENERATED_SCHEMAS_FILE);
        expect(["CAMERA_SCHEMA_ENTRY", "SPRITE_SCHEMA_ENTRY", "SPRITE_IMAGE_ASSET_TYPE_ENTRY"].every(name => listed(engine, name))).toBe(true);
        expect(["RENDER_MESH_SCHEMA_ENTRY", "MESH_ASSET_TYPE_ENTRY", "POINT_LIGHT_SCHEMA_ENTRY"].some(name => engine.includes(name))).toBe(false);
    });

    test("each host lists its own backend's named settings and carries the other backends' type names", () => {
        const {schemas} = generate({[SCENE_FILE]: sceneNaming("SpriteCellPassSettings", "SpritePixelPassSettings")});
        const cells = sourceOf(schemas, generatedBackendSchemasFile("cells"));
        expect(listed(cells, "SPRITE_CELL_PASS_SETTINGS_SCHEMA_ENTRY")).toBe(true);
        expect(cells.includes(`"SpritePixelPassSettings"`) && !cells.includes(`"SpriteCellPassSettings"`)).toBe(true);
        const gpu = sourceOf(schemas, generatedBackendSchemasFile("gpu"));
        expect(listed(gpu, "SPRITE_PIXEL_PASS_SETTINGS_SCHEMA_ENTRY")).toBe(true);
        expect(gpu.includes(`"MeshPixelPassSettings"`) && gpu.includes(`"SpriteCellPassSettings"`)).toBe(true);
    });

    test("an engine class the project's code uses is reachable, and so are the asset types its fields load", () => {
        const code = `import {RenderMesh} from "@jsengine/engine/rendering/3d";\nexport const MESH_HOLDER = RenderMesh;\n`;
        const engine = sourceOf(generate({[CODE_FILE]: code}).schemas, GENERATED_SCHEMAS_FILE);
        expect(listed(engine, "RENDER_MESH_SCHEMA_ENTRY") && listed(engine, "MESH_ASSET_TYPE_ENTRY")).toBe(true);
    });

    test("Random is reachable only when the project's data names it, not when code uses it", () => {
        const code = `import {Random} from "@jsengine/engine/math";\nexport const DICE = new Random();\n`;
        expect(sourceOf(generate({[CODE_FILE]: code}).schemas, GENERATED_SCHEMAS_FILE).includes("RANDOM_SCHEMA_ENTRY")).toBe(false);
        expect(listed(sourceOf(generate({[DATA_ASSET_FILE]: dataAssetOf("Random")}).schemas, GENERATED_SCHEMAS_FILE), "RANDOM_SCHEMA_ENTRY")).toBe(true);
        const bound = generate({}, {name: "Reach", resources: [{type: "Random", path: DATA_ASSET_FILE}]});
        expect(listed(sourceOf(bound.schemas, GENERATED_SCHEMAS_FILE), "RANDOM_SCHEMA_ENTRY")).toBe(true);
    });

    test("the keep list makes a type reachable, and a kept name nothing provides is a warning", () => {
        const kept = generate({}, {name: "Reach", keep: ["PointLight", "Nothing"]});
        expect(listed(sourceOf(kept.schemas, GENERATED_SCHEMAS_FILE), "POINT_LIGHT_SCHEMA_ENTRY")).toBe(true);
        expect(kept.schemas.warnings).toEqual([`keep: "Nothing" ${UNMATCHED_KEEP_WARNING}; remove it from ${PROJECT_MANIFEST_FILE}`]);
    });

    test("a type the project's data names that no schema provides is a warning naming the file", () => {
        expect(generate({[SCENE_FILE]: sceneNaming("Phantom")}).schemas.warnings).toEqual([`${SCENE_FILE} names "Phantom", ${UNKNOWN_DATA_TYPE_WARNING}`]);
    });
});

describe("reachable render passes", () => {
    test("a backend creates only the passes whose types the project names, in the standard order", () => {
        const twoD = sourceOf(generate({[SCENE_FILE]: sceneNaming("Sprite", "TextSprite")}).systems, generatedBackendSystemsFile("pixels"));
        expect(listed(twoD, "...PIXELS_SPRITE_PASSES") && listed(twoD, "...PIXELS_WORLD_TEXT_PASSES")).toBe(true);
        expect(twoD.includes("PIXELS_UI_PASSES") || twoD.includes("PIXELS_MESH_PASSES")).toBe(false);
        const withUi = sourceOf(generate({[SCENE_FILE]: sceneNaming("Sprite", "TextSprite", "RenderMesh"), [PREFAB_FILE]: sceneNaming("UiText")}).systems, generatedBackendSystemsFile("cells"));
        const order = ["CELLS_MESH_PASSES", "CELLS_SPRITE_PASSES", "CELLS_WORLD_TEXT_PASSES", "CELLS_UI_PASSES"].map(name => withUi.indexOf(`    ...${name},`));
        expect(order.every((position, index) => position >= 0 && (index === 0 || position > order[index - 1]))).toBe(true);
    });

    test("any one UI node type brings the UI passes, and root settings alone do not", () => {
        const withText = sourceOf(generate({[SCENE_FILE]: sceneNaming("UiText")}).systems, generatedBackendSystemsFile("cells"));
        expect(listed(withText, "...CELLS_UI_PASSES")).toBe(true);
        const withLayout = sourceOf(generate({[SCENE_FILE]: sceneNaming("UiLayout")}).systems, generatedBackendSystemsFile("pixels"));
        expect(listed(withLayout, "...PIXELS_UI_PASSES")).toBe(true);
        const settingsOnly = sourceOf(generate({[SCENE_FILE]: sceneNaming("UiSortOrder", "UiDisplaySettings")}).systems, generatedBackendSystemsFile("cells"));
        expect(settingsOnly.includes("CELLS_UI_PASSES")).toBe(false);
    });

    test("on gpu a UI node type brings the gpu UI pass and no pixels UI pass, and a world view brings the gpu world view pass too", () => {
        const withText = sourceOf(generate({[SCENE_FILE]: sceneNaming("UiText")}).systems, generatedBackendSystemsFile("gpu"));
        expect([listed(withText, "...GPU_UI_PASSES"), withText.includes("PIXELS_UI_PASSES"), withText.includes("GPU_UI_WORLD_VIEW_PASSES")]).toEqual([true, false, false]);
        const withView = sourceOf(generate({[SCENE_FILE]: sceneNaming("UiWorldView")}).systems, generatedBackendSystemsFile("gpu"));
        expect([listed(withView, "...GPU_UI_PASSES"), listed(withView, "...GPU_UI_WORLD_VIEW_PASSES")]).toEqual([true, true]);
    });

    test("a splash in the manifest brings the UI passes and the camera and UI schemas it draws with", () => {
        const {schemas, systems} = generate({}, {name: "Reach", splash: true});
        expect(listed(sourceOf(systems, generatedBackendSystemsFile("cells")), "...CELLS_UI_PASSES")).toBe(true);
        expect(listed(sourceOf(systems, generatedBackendSystemsFile("pixels")), "...PIXELS_UI_PASSES")).toBe(true);
        const engine = sourceOf(schemas, GENERATED_SCHEMAS_FILE);
        expect(["CAMERA_SCHEMA_ENTRY", "UI_TEXT_SCHEMA_ENTRY", "UI_IMAGE_SCHEMA_ENTRY", "SPRITE_IMAGE_ASSET_TYPE_ENTRY"].every(name => listed(engine, name))).toBe(true);
        expect(sourceOf(generate({}).systems, generatedBackendSystemsFile("cells")).includes("CELLS_UI_PASSES")).toBe(false);
    });

    test("the gpu host pairs the gpu mesh and sprite passes with the world text pass drawing into the overlay", () => {
        const gpu = sourceOf(generate({[SCENE_FILE]: sceneNaming("RenderMesh", "Sprite", "TextSprite")}).systems, generatedBackendSystemsFile("gpu"));
        expect(listed(gpu, "...GPU_MESH_PASSES") && listed(gpu, "...GPU_SPRITE_PASSES") && listed(gpu, "...GPU_WORLD_TEXT_PASSES")).toBe(true);
        expect(gpu.includes("@jsengine/backends/gpu/2d")).toBe(true);
        expect(gpu.includes("PIXELS_MESH_PASSES") || gpu.includes("PIXELS_SPRITE_PASSES")).toBe(false);
        const meshesOnly = sourceOf(generate({[SCENE_FILE]: sceneNaming("RenderMesh")}).systems, generatedBackendSystemsFile("gpu"));
        expect(meshesOnly.includes("GPU_SPRITE_PASSES") || meshesOnly.includes("@jsengine/backends/gpu/2d")).toBe(false);
    });
});

describe("reachable engine system lists", () => {
    const physicsListed = (files: FixtureFiles) => listed(sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE), "...PHYSICS_SYSTEMS");
    const uiInputListed = (files: FixtureFiles) => listed(sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE), "...UI_INPUT_SYSTEMS");

    test("a collider in a prefab brings the physics systems", () => {
        expect(physicsListed({[PREFAB_FILE]: sceneNaming("LocalPosition", "SphereCollider")})).toBe(true);
    });

    test("a collider class the project's code names brings the physics systems", () => {
        expect(physicsListed({[CODE_FILE]: `import {BoxCollider} from "@jsengine/engine/physics";\nexport const WALL = new BoxCollider();\n`})).toBe(true);
    });

    test("a capsule in a scene brings the physics systems and, after them, the capsule collider systems", () => {
        const shared = sourceOf(generate({[SCENE_FILE]: sceneNaming("LocalPosition", "CapsuleCollider")}).systems, GENERATED_SYSTEMS_FILE).split("\r\n");
        const physics = shared.indexOf("    ...PHYSICS_SYSTEMS,"), capsules = shared.indexOf("    ...CAPSULE_COLLIDER_SYSTEMS,");
        expect([physics >= 0, capsules > physics, shared.some(line => line.includes("RIGID_BODY_SYSTEMS"))]).toEqual([true, true, false]);
    });

    test("other colliders and bodies bring no capsule collider systems", () => {
        const shared = sourceOf(generate({[SCENE_FILE]: sceneNaming("LocalPosition", "SphereCollider", "BoxCollider", "PhysicsBody")}).systems, GENERATED_SYSTEMS_FILE);
        expect(shared.includes("CAPSULE_COLLIDER_SYSTEMS")).toBe(false);
    });

    test("a project naming no physics component gets no physics systems", () => {
        expect(physicsListed({[SCENE_FILE]: sceneNaming("Camera", "Sprite"), [CODE_FILE]: `import {LocalPosition} from "@jsengine/engine/translation";\nexport const ORIGIN = new LocalPosition();\n`})).toBe(false);
    });

    test("a PhysicsBody brings the rigid body systems, listed after the physics systems", () => {
        const shared = sourceOf(generate({[PREFAB_FILE]: sceneNaming("LocalPosition", "PhysicsBody", "Velocity")}).systems, GENERATED_SYSTEMS_FILE).split("\r\n");
        const physics = shared.indexOf("    ...PHYSICS_SYSTEMS,"), rigidBodies = shared.indexOf("    ...RIGID_BODY_SYSTEMS,");
        expect(physics >= 0 && rigidBodies > physics).toBe(true);
    });

    test("colliders without a PhysicsBody bring the physics systems but not the rigid body systems", () => {
        const shared = sourceOf(generate({[SCENE_FILE]: sceneNaming("LocalPosition", "SphereCollider")}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(shared, "...PHYSICS_SYSTEMS"), shared.includes("RIGID_BODY_SYSTEMS")]).toEqual([true, false]);
    });

    test("AngularVelocity brings the angular motion systems, and nothing else does", () => {
        const angularListed = (files: FixtureFiles) => listed(sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE), "...ANGULAR_MOTION_SYSTEMS");
        expect(angularListed({[PREFAB_FILE]: sceneNaming("LocalRotation", "AngularVelocity")})).toBe(true);
        expect(angularListed({[PREFAB_FILE]: sceneNaming("LocalRotation", "Velocity", "PhysicsBody")})).toBe(false);
    });

    test("PanCamera brings the pan camera systems and FlyCamera the fly camera systems, each only with its own component", () => {
        const camerasListed = (files: FixtureFiles) => {
            const shared = sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE);
            return [listed(shared, "...PAN_CAMERA_SYSTEMS"), listed(shared, "...FLY_CAMERA_SYSTEMS")];
        };
        expect(camerasListed({[SCENE_FILE]: sceneNaming("Camera", "PanCamera")})).toEqual([true, false]);
        expect(camerasListed({[SCENE_FILE]: sceneNaming("Camera", "FlyCamera")})).toEqual([false, true]);
        expect(camerasListed({[SCENE_FILE]: sceneNaming("Camera")})).toEqual([false, false]);
    });

    test("an interactable in a prefab brings the UI input systems", () => {
        expect(uiInputListed({[PREFAB_FILE]: sceneNaming("UiBox", "UiInteractable")})).toBe(true);
    });

    test("a text field class the project's code names brings the UI input systems", () => {
        expect(uiInputListed({[CODE_FILE]: `import {UiTextField} from "@jsengine/engine/ui";\nexport const NAME_FIELD = new UiTextField();\n`})).toBe(true);
    });

    test("a project showing only text and images gets no UI input systems", () => {
        expect(uiInputListed({[SCENE_FILE]: sceneNaming("UiText", "UiImage"), [CODE_FILE]: `import {UiText} from "@jsengine/engine/ui";\nexport const LABEL = new UiText();\n`})).toBe(false);
    });

    const gamepadListed = (files: FixtureFiles) => listed(sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE), "...GAMEPAD_SYSTEMS");

    test("code naming Gamepads brings the gamepad systems", () => {
        expect(gamepadListed({[CODE_FILE]: `import {ANY_PAD, Gamepads} from "@jsengine/engine/input";\nexport const PADS = [Gamepads, ANY_PAD];\n`})).toBe(true);
    });

    test("a data asset or a scene naming GamepadSettings brings the gamepad systems", () => {
        expect(gamepadListed({[DATA_ASSET_FILE]: dataAssetOf("GamepadSettings")})).toBe(true);
        expect(gamepadListed({[SCENE_FILE]: sceneWithResource("GamepadSettings")})).toBe(true);
    });

    test("a GamepadLayouts data asset brings the gamepad systems", () => {
        expect(gamepadListed({[DATA_ASSET_FILE]: dataAssetOf("GamepadLayouts")})).toBe(true);
    });

    test("a project naming neither Gamepads nor GamepadSettings gets no gamepad systems", () => {
        const code = `import {Input, Key} from "@jsengine/engine/input";\nexport const KEYS = [Input, Key.Space];\n`;
        expect(gamepadListed({[SCENE_FILE]: sceneNaming("Camera"), [CODE_FILE]: code})).toBe(false);
    });

    test("an InputMap data asset with a pad button binding brings the gamepad systems", () => {
        expect(gamepadListed({[INPUT_MAP_FILE]: dataAssetWithFields("InputMap", {actions: [KEY_ACTION, {...KEY_ACTION, name: "jump", gamepadButtons: ["South"]}]})})).toBe(true);
    });

    test("an InputMap data asset binding only keys brings no gamepad systems", () => {
        expect(gamepadListed({[INPUT_MAP_FILE]: dataAssetWithFields("InputMap", {actions: [KEY_ACTION, {...KEY_ACTION, name: "jump", gamepadButtons: [], gamepadAxes: []}]})})).toBe(false);
    });

    test("a scene whose InputMap resource binds a pad axis brings the gamepad systems", () => {
        const scene = sceneWithResourceFields("InputMap", {actions: [{...KEY_ACTION, gamepadAxes: [{axis: "LeftX", direction: "Negative", threshold: HALF_DEFLECTION}]}]});
        expect(gamepadListed({[SCENE_FILE]: scene})).toBe(true);
        expect(gamepadListed({[SCENE_FILE]: sceneWithResourceFields("InputMap", {actions: [KEY_ACTION]})})).toBe(false);
    });

    const touchControlsListed = (files: FixtureFiles) => listed(sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE), "...TOUCH_CONTROL_SYSTEMS");

    test("a TouchControls data asset or scene resource, or code naming TouchControls, brings the touch control systems", () => {
        expect(touchControlsListed({[DATA_ASSET_FILE]: dataAssetOf("TouchControls")})).toBe(true);
        expect(touchControlsListed({[SCENE_FILE]: sceneWithResource("TouchControls")})).toBe(true);
        expect(touchControlsListed({[CODE_FILE]: `import {TouchControls} from "@jsengine/engine/input";
export const CONTROLS = TouchControls;
`})).toBe(true);
    });

    test("a project binding pads without TouchControls gets no touch control systems", () => {
        const padInputMap = dataAssetWithFields("InputMap", {actions: [{...KEY_ACTION, gamepadButtons: ["South"]}]});
        expect(touchControlsListed({[INPUT_MAP_FILE]: padInputMap, [DATA_ASSET_FILE]: dataAssetOf("GamepadSettings")})).toBe(false);
    });

    const lagCompensationListed = (files: FixtureFiles) => {
        const shared = sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE);
        return [listed(shared, "...NETWORK_SYSTEMS"), listed(shared, "...LAG_COMPENSATION_SYSTEMS")];
    };

    test("LagCompensated in a ghost prefab, or code naming LagCompensated, brings the lag compensation systems after the network systems", () => {
        expect(lagCompensationListed({[PREFAB_FILE]: sceneNaming("Ghost", "LagCompensated", "LocalPosition")})).toEqual([true, true]);
        const code = `import {LagCompensated, NetworkServer} from "@jsengine/engine/network";\nexport const TAGS = [LagCompensated, NetworkServer];\n`;
        expect(lagCompensationListed({[CODE_FILE]: code})).toEqual([true, true]);
        const shared = sourceOf(generate({[PREFAB_FILE]: sceneNaming("Ghost", "LagCompensated")}).systems, GENERATED_SYSTEMS_FILE).split("\r\n");
        expect(shared.indexOf("    ...LAG_COMPENSATION_SYSTEMS,") > shared.indexOf("    ...NETWORK_SYSTEMS,")).toBe(true);
    });

    test("a networked project that never names LagCompensated gets no lag compensation systems, even when its code looks positions up", () => {
        const code = `import {LagCompensatedPosition, lagCompensatedPositionOf, NetworkServer} from "@jsengine/engine/network";\nexport const LOOKUP = [LagCompensatedPosition, lagCompensatedPositionOf, NetworkServer];\n`;
        expect(lagCompensationListed({[PREFAB_FILE]: sceneNaming("Ghost", "GhostOwner", "LocalPosition"), [CODE_FILE]: code})).toEqual([true, false]);
    });

    const lastInputDeviceListed = (files: FixtureFiles) => listed(sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE), "...LAST_INPUT_DEVICE_SYSTEMS");

    test("code naming LastInputDevice or calling lastInputDeviceOf brings the last input device system", () => {
        expect(lastInputDeviceListed({[CODE_FILE]: `import {LastInputDevice} from "@jsengine/engine/input";\nexport const DEVICE = LastInputDevice;\n`})).toBe(true);
        const call = `import {InputDevice, lastInputDeviceOf} from "@jsengine/engine/input";\nimport type {World} from "@jsengine/engine/core";\nexport function onPad(world: World): boolean {\n    return lastInputDeviceOf(world) === InputDevice.Gamepad;\n}\n`;
        expect(lastInputDeviceListed({[CODE_FILE]: call})).toBe(true);
    });

    test("a project binding pads and touch controls without naming the last input device gets no last input device system", () => {
        const padInputMap = dataAssetWithFields("InputMap", {actions: [{...KEY_ACTION, gamepadButtons: ["South"]}]});
        const code = `import {InputDevice} from "@jsengine/engine/input";\nexport const DEVICES = InputDevice;\n`;
        expect(lastInputDeviceListed({[INPUT_MAP_FILE]: padInputMap, [DATA_ASSET_FILE]: dataAssetOf("TouchControls"), [CODE_FILE]: code})).toBe(false);
    });

    const taskSystemsListed = (files: FixtureFiles) => listed(sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE), "...TASK_SYSTEMS");

    test("code calling startTask or startSceneLoad, or extending TaskComponent, brings the task system", () => {
        const start = `import type {Entity, World} from "@jsengine/engine/core";\nimport {POLLED_ONCE, startTask} from "@jsengine/engine/tasks";\nimport type {TaskComponent} from "@jsengine/engine/tasks";\nexport function begin(world: World, entity: Entity, task: TaskComponent): void {\n    startTask(world, world.entityManager, entity, task, POLLED_ONCE);\n}\n`;
        expect(taskSystemsListed({[CODE_FILE]: start})).toBe(true);
        const subclass = `import {TaskComponent} from "@jsengine/engine/tasks";\nexport class Fetch extends TaskComponent<string> {\n    public run(): Promise<string> {\n        return Promise.resolve("fetched");\n    }\n}\n`;
        expect(taskSystemsListed({[CODE_FILE]: subclass})).toBe(true);
        const sceneLoad = `import type {Entity, World} from "@jsengine/engine/core";\nimport {startSceneLoad} from "@jsengine/engine/scene";\nexport function travel(world: World, entity: Entity): void {\n    startSceneLoad(world, world.entityManager, entity, "scenes/next.scene.json");\n}\n`;
        expect(taskSystemsListed({[CODE_FILE]: sceneLoad})).toBe(true);
    });

    test("code hosting a child world brings the task system that runs its hosting task and the system that triggers polled children", () => {
        const hosting = `import type {Entity, World} from "@jsengine/engine/core";\nimport {startHostedWorld} from "@jsengine/engine/hostedWorlds";\nimport type {HostedWorker} from "@jsengine/engine/hostedWorlds";\nimport {FREE_RUNNING} from "@jsengine/engine/tasks";\nexport function host(world: World, entity: Entity, worker: HostedWorker): void {\n    startHostedWorld(world, world.entityManager, entity, {placement: "ownWorker", worker}, FREE_RUNNING);\n}\n`;
        const shared = sourceOf(generate({[CODE_FILE]: hosting}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(shared, "...TASK_SYSTEMS"), listed(shared, "...HOSTED_WORLD_SYSTEMS")]).toEqual([true, true]);
    });

    test("a project that starts no task gets no task system", () => {
        expect(taskSystemsListed({[SCENE_FILE]: sceneNaming("LocalPosition", "AudioSource")})).toBe(false);
    });

    test("an AudioSource in a scene brings the audio systems, host command playback included", () => {
        const audioListed = listed(sourceOf(generate({[SCENE_FILE]: sceneNaming("LocalPosition", "AudioSource")}).systems, GENERATED_SYSTEMS_FILE), "...AUDIO_SYSTEMS");
        expect([audioListed, AUDIO_SYSTEMS.includes(HostCommandPlaybackGroup)]).toEqual([true, true]);
    });

    test("AudioOneShot named by the project's code brings the audio systems", () => {
        const code = `import {AudioClip, AudioOneShot} from "@jsengine/engine/audio";\nimport type {World} from "@jsengine/engine/core";\nexport function pop(world: World, clip: AudioClip): void {\n    AudioOneShot.play(world, clip);\n}\n`;
        expect(listed(sourceOf(generate({[CODE_FILE]: code}).systems, GENERATED_SYSTEMS_FILE), "...AUDIO_SYSTEMS")).toBe(true);
    });

    const musicPlayerListed = (files: FixtureFiles) => {
        const shared = sourceOf(generate(files).systems, GENERATED_SYSTEMS_FILE);
        return [listed(shared, "...MUSIC_PLAYER_SYSTEMS"), listed(shared, "...AUDIO_SYSTEMS")];
    };

    test("code naming MusicPlayer brings the music player and the audio systems", () => {
        const code = `import type {AudioClip} from "@jsengine/engine/audio";\nimport {MusicPlayer} from "@jsengine/engine/audio/music";\nimport type {World} from "@jsengine/engine/core";\nexport function playTrack(world: World, clip: AudioClip): void {\n    world.resources.getOrCreate(MusicPlayer).track = clip;\n}\n`;
        expect(musicPlayerListed({[CODE_FILE]: code})).toEqual([true, true]);
    });

    test("a project playing sounds without naming MusicPlayer gets no music player system", () => {
        const code = `import {AudioClip, AudioSource} from "@jsengine/engine/audio";\nimport type {World} from "@jsengine/engine/core";\nexport function pop(world: World, clip: AudioClip): void {\n    AudioSource.playClip(world, clip);\n}\n`;
        expect(musicPlayerListed({[SCENE_FILE]: sceneNaming("LocalPosition", "AudioSource"), [CODE_FILE]: code})).toEqual([false, true]);
    });

    test("a project naming no audio component gets no audio systems", () => {
        const shared = sourceOf(generate({[SCENE_FILE]: sceneNaming("Camera", "Sprite", "SphereCollider")}).systems, GENERATED_SYSTEMS_FILE);
        expect([shared.includes("AUDIO_SYSTEMS"), shared.includes("HostCommand")]).toEqual([false, false]);
    });

    test("a button in a prefab brings the button system and the UI input systems, and a scene without one brings neither button system", () => {
        const withButton = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiButton", "UiText")}).systems, GENERATED_SYSTEMS_FILE);
        expect(listed(withButton, "...UI_BUTTON_SYSTEMS") && listed(withButton, "...UI_INPUT_SYSTEMS")).toBe(true);
        const withoutButton = sourceOf(generate({[SCENE_FILE]: sceneNaming("UiBox", "UiInteractable", "UiText")}).systems, GENERATED_SYSTEMS_FILE);
        expect(withoutButton.includes("UI_BUTTON_SYSTEMS")).toBe(false);
        expect(listed(withoutButton, "...UI_INPUT_SYSTEMS")).toBe(true);
    });

    test("a toggle in a prefab brings the toggle, button and UI input systems, and a button alone brings no toggle systems", () => {
        const withToggle = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiToggle")}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(withToggle, "...UI_TOGGLE_SYSTEMS"), listed(withToggle, "...UI_BUTTON_SYSTEMS"), listed(withToggle, "...UI_INPUT_SYSTEMS")]).toEqual([true, true, true]);
        const buttonOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiButton", "UiText")}).systems, GENERATED_SYSTEMS_FILE);
        expect(buttonOnly.includes("UI_TOGGLE_SYSTEMS")).toBe(false);
    });

    test("a slider in a prefab brings the slider, button and UI input systems, and a toggle alone brings no slider systems", () => {
        const withSlider = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiSlider")}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(withSlider, "...UI_SLIDER_SYSTEMS"), listed(withSlider, "...UI_BUTTON_SYSTEMS"), listed(withSlider, "...UI_INPUT_SYSTEMS")]).toEqual([true, true, true]);
        const toggleOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiToggle")}).systems, GENERATED_SYSTEMS_FILE);
        expect(toggleOnly.includes("UI_SLIDER_SYSTEMS")).toBe(false);
    });

    test("a number field in a prefab brings the number field and UI input systems but no button systems, and a text field alone brings no number field systems", () => {
        const withNumberField = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiNumberField")}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(withNumberField, "...UI_NUMBER_FIELD_SYSTEMS"), listed(withNumberField, "...UI_INPUT_SYSTEMS"), withNumberField.includes("UI_BUTTON_SYSTEMS")]).toEqual([true, true, false]);
        const textFieldOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiTextField")}).systems, GENERATED_SYSTEMS_FILE);
        expect(textFieldOnly.includes("UI_NUMBER_FIELD_SYSTEMS")).toBe(false);
    });

    test("a vector field in a prefab brings the vector field, number field and UI input systems but no button systems, and a number field alone brings no vector field systems", () => {
        const withVectorField = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiVectorField")}).systems, GENERATED_SYSTEMS_FILE);
        const lists = ["...UI_VECTOR_FIELD_SYSTEMS", "...UI_NUMBER_FIELD_SYSTEMS", "...UI_INPUT_SYSTEMS"];
        expect([...lists.map(list => listed(withVectorField, list)), withVectorField.includes("UI_BUTTON_SYSTEMS")]).toEqual([true, true, true, false]);
        const numberFieldOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiNumberField")}).systems, GENERATED_SYSTEMS_FILE);
        expect(numberFieldOnly.includes("UI_VECTOR_FIELD_SYSTEMS")).toBe(false);
    });

    test("a colour field in a prefab brings the colour field, popup, button and UI input systems, and a button or a popup alone brings no colour field systems", () => {
        const withColorField = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiColorField")}).systems, GENERATED_SYSTEMS_FILE);
        const lists = ["...UI_COLOR_FIELD_SYSTEMS", "...UI_POPUP_SYSTEMS", "...UI_BUTTON_SYSTEMS", "...UI_INPUT_SYSTEMS"];
        expect(lists.map(list => listed(withColorField, list))).toEqual([true, true, true, true]);
        const buttonOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiButton")}).systems, GENERATED_SYSTEMS_FILE);
        const popupOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiPopup")}).systems, GENERATED_SYSTEMS_FILE);
        expect([buttonOnly.includes("UI_COLOR_FIELD_SYSTEMS"), popupOnly.includes("UI_COLOR_FIELD_SYSTEMS")]).toEqual([false, false]);
    });

    test("a dropdown in a prefab brings the dropdown, popup, button and UI input systems, and a slider alone brings neither dropdown nor popup systems", () => {
        const withDropdown = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiDropdown")}).systems, GENERATED_SYSTEMS_FILE);
        const lists = ["...UI_DROPDOWN_SYSTEMS", "...UI_POPUP_SYSTEMS", "...UI_BUTTON_SYSTEMS", "...UI_INPUT_SYSTEMS"];
        expect(lists.map(list => listed(withDropdown, list))).toEqual([true, true, true, true]);
        const sliderOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiSlider")}).systems, GENERATED_SYSTEMS_FILE);
        expect([sliderOnly.includes("UI_DROPDOWN_SYSTEMS"), sliderOnly.includes("UI_POPUP_SYSTEMS")]).toEqual([false, false]);
    });

    test("a popup the project's code opens brings the popup and UI input systems but no dropdown systems", () => {
        const code = `import {UiPopup} from "@jsengine/engine/ui";
export const HINT = new UiPopup();
`;
        const withPopup = sourceOf(generate({[CODE_FILE]: code}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(withPopup, "...UI_POPUP_SYSTEMS"), listed(withPopup, "...UI_INPUT_SYSTEMS"), withPopup.includes("UI_DROPDOWN_SYSTEMS")]).toEqual([true, true, false]);
    });

    test("a modal in a prefab brings the modal and UI input systems but no popup or button systems, and a popup alone brings no modal systems", () => {
        const withModal = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiModal")}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(withModal, "...UI_MODAL_SYSTEMS"), listed(withModal, "...UI_INPUT_SYSTEMS"), withModal.includes("UI_POPUP_SYSTEMS"), withModal.includes("UI_BUTTON_SYSTEMS")])
            .toEqual([true, true, false, false]);
        const popupOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiPopup")}).systems, GENERATED_SYSTEMS_FILE);
        expect(popupOnly.includes("UI_MODAL_SYSTEMS")).toBe(false);
    });

    test("a tooltip in a prefab brings the tooltip, popup and UI input systems, and a button alone brings no tooltip systems", () => {
        const withTooltip = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiTooltip", "UiText")}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(withTooltip, "...UI_TOOLTIP_SYSTEMS"), listed(withTooltip, "...UI_POPUP_SYSTEMS"), listed(withTooltip, "...UI_INPUT_SYSTEMS")]).toEqual([true, true, true]);
        const buttonOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiButton", "UiText")}).systems, GENERATED_SYSTEMS_FILE);
        expect(buttonOnly.includes("UI_TOOLTIP_SYSTEMS")).toBe(false);
    });

    test("a list in a prefab brings the list and UI input systems but no button or popup systems, and a scroll region alone brings no list systems", () => {
        const withList = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiList")}).systems, GENERATED_SYSTEMS_FILE);
        expect([listed(withList, "...UI_LIST_SYSTEMS"), listed(withList, "...UI_INPUT_SYSTEMS"), withList.includes("UI_BUTTON_SYSTEMS"), withList.includes("UI_POPUP_SYSTEMS")])
            .toEqual([true, true, false, false]);
        const scrollOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiScroll", "UiText")}).systems, GENERATED_SYSTEMS_FILE);
        expect(scrollOnly.includes("UI_LIST_SYSTEMS")).toBe(false);
    });

    test("a menu bar in a prefab brings the menu, popup, tooltip and UI input systems, and a list alone brings no menu systems", () => {
        const withMenuBar = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiMenuBar", "UiLayout")}).systems, GENERATED_SYSTEMS_FILE);
        const lists = ["...UI_MENU_SYSTEMS", "...UI_POPUP_SYSTEMS", "...UI_TOOLTIP_SYSTEMS", "...UI_INPUT_SYSTEMS"];
        expect(lists.map(list => listed(withMenuBar, list))).toEqual([true, true, true, true]);
        const listOnly = sourceOf(generate({[PREFAB_FILE]: sceneNaming("UiList")}).systems, GENERATED_SYSTEMS_FILE);
        expect(listOnly.includes("UI_MENU_SYSTEMS")).toBe(false);
    });

    test("a context menu the project's code opens brings the menu systems and the menu schema, though no class is named", () => {
        const code = `import {menuItem, openUiContextMenu} from "@jsengine/engine/ui";
import type {World, Entity} from "@jsengine/engine/core";
export function openMenu(world: World, owner: Entity): Entity {
    return openUiContextMenu(world, owner, [menuItem("copy", "Copy")], 0, 0);
}
`;
        const generated = generate({[CODE_FILE]: code});
        const systems = sourceOf(generated.systems, GENERATED_SYSTEMS_FILE);
        expect([listed(systems, "...UI_MENU_SYSTEMS"), listed(systems, "...UI_POPUP_SYSTEMS"), listed(systems, "...UI_INPUT_SYSTEMS")]).toEqual([true, true, true]);
        expect(listed(sourceOf(generated.schemas, GENERATED_SCHEMAS_FILE), "UI_MENU_SCHEMA_ENTRY")).toBe(true);
        const itemsOnly = sourceOf(generate({[CODE_FILE]: `import {menuItem} from "@jsengine/engine/ui";\nexport const COPY = menuItem("copy", "Copy");\n`}).systems, GENERATED_SYSTEMS_FILE);
        expect(itemsOnly.includes("UI_MENU_SYSTEMS")).toBe(false);
    });

    test("a widget theme is reachable only when the project's data names it, not when code uses it", () => {
        const code = `import {UiButtonTheme} from "@jsengine/engine/ui";\nexport const THEME = new UiButtonTheme();\n`;
        expect(sourceOf(generate({[CODE_FILE]: code}).schemas, GENERATED_SCHEMAS_FILE).includes("UI_BUTTON_THEME_SCHEMA_ENTRY")).toBe(false);
        const bound = generate({}, {name: "Reach", resources: [{type: "UiButtonTheme", path: THEME_ASSET_FILE}]});
        expect(listed(sourceOf(bound.schemas, GENERATED_SCHEMAS_FILE), "UI_BUTTON_THEME_SCHEMA_ENTRY")).toBe(true);
    });
});
