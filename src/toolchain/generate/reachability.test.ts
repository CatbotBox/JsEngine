import {describe, expect, test} from "../../engine/testing/harness";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {dataAssetText, sceneText} from "../../engine/testing/sceneDocuments";
import {GENERATED_SCHEMAS_FILE, GENERATED_SYSTEMS_FILE, generatedBackendSchemasFile, generatedBackendSystemsFile} from "../projectLayout";
import {sourceOf, withProject} from "../testing/projectFixture";
import type {ProjectFiles} from "../testing/projectFixture";
import type {GeneratorOutput} from "./generatedHeader";
import {UNKNOWN_DATA_TYPE_WARNING, UNMATCHED_KEEP_WARNING} from "./reachability";
import {SCHEMAS_GENERATOR} from "./schemas";
import {SYSTEMS_GENERATOR} from "./systems";

const SCENE_FILE = "scenes/main.scene.json";
const PREFAB_FILE = "prefabs/label.prefab.json";
const DATA_ASSET_FILE = "assets/settings.asset.json";
const CODE_FILE = "game.ts";
const KEY_ACTION = {name: "quit", keys: ["Escape"], chords: [], buttons: []};
const HALF_DEFLECTION = 0.5;
const LISTED_ENTRY = /^ {4}(\S+),\r$/gm;
const SYSTEM_LIST = /^ {4}\.\.\.([A-Z0-9_]+)_SYSTEMS,\r$/gm;

const LISTS_BY_COMPONENT: Readonly<Record<string, string>> = {
    SphereCollider: "PHYSICS",
    AABBCollider: "PHYSICS",
    BoxCollider: "PHYSICS",
    CapsuleCollider: "PHYSICS CAPSULE_COLLIDER",
    PhysicsBody: "PHYSICS RIGID_BODY",
    AngularVelocity: "ANGULAR_MOTION",
    PanCamera: "PAN_CAMERA",
    FlyCamera: "FLY_CAMERA",
    UiInteractable: "UI_INPUT",
    UiFocusable: "UI_INPUT",
    UiFocusScope: "UI_INPUT",
    UiShortcut: "UI_INPUT",
    UiTextField: "UI_INPUT",
    UiHitTest: "UI_INPUT",
    UiBlocksGameInput: "UI_INPUT",
    UiScroll: "UI_INPUT UI_SCROLL_LAYOUT",
    UiScreenFit: "UI_SCREEN_FIT",
    UiButton: "UI_INPUT UI_BUTTON",
    UiToggle: "UI_INPUT UI_BUTTON UI_TOGGLE",
    UiSlider: "UI_INPUT UI_BUTTON UI_SLIDER",
    UiNumberField: "UI_INPUT UI_NUMBER_FIELD",
    UiVectorField: "UI_INPUT UI_NUMBER_FIELD UI_VECTOR_FIELD",
    UiPopup: "UI_INPUT UI_POPUP",
    UiColorField: "UI_INPUT UI_BUTTON UI_POPUP UI_COLOR_FIELD",
    UiDropdown: "UI_INPUT UI_SCROLL_LAYOUT UI_BUTTON UI_POPUP UI_DROPDOWN",
    UiModal: "UI_INPUT UI_MODAL",
    UiTooltip: "UI_INPUT UI_POPUP UI_TOOLTIP",
    UiGrid: "UI_INPUT UI_SCROLL_LAYOUT UI_GRID UI_LIST",
    UiToast: "UI_INPUT UI_TOAST",
    UiTextArea: "UI_INPUT UI_TEXT_AREA",
    UiRichText: "UI_INPUT UI_RICH_TEXT",
    UiList: "UI_INPUT UI_SCROLL_LAYOUT UI_LIST",
    UiTreeView: "UI_INPUT UI_SCROLL_LAYOUT UI_LIST UI_TREE_VIEW UI_DRAG_DROP",
    UiDraggable: "UI_INPUT UI_DRAG_DROP",
    UiDropTarget: "UI_INPUT UI_DRAG_DROP",
    UiMenu: "UI_INPUT UI_POPUP UI_TOOLTIP UI_MENU",
    UiMenuBar: "UI_INPUT UI_POPUP UI_TOOLTIP UI_MENU",
    UiSplit: "UI_INPUT UI_SPLIT",
    UiTabs: "UI_INPUT UI_SCROLL_LAYOUT UI_TABS",
    UiDock: "UI_INPUT UI_SCROLL_LAYOUT UI_DRAG_DROP UI_SPLIT UI_TABS UI_DOCK",
    UiFoldout: "UI_INPUT UI_FOLDOUT",
    UiPicker: "UI_INPUT UI_SCROLL_LAYOUT UI_POPUP UI_LIST UI_PICKER",
    UiBindButton: "UI_INPUT UI_BUTTON UI_BIND_BUTTON GAMEPAD",
    TileMap: "TILE_MAP",
    TileCollider: "PHYSICS TILE_COLLIDER",
    PathTiles: "TILE_PATH",
    PathColliders: "COLLIDER_PATH",
    PathFollower: "PATH_FOLLOW",
    PathGrid: "",
    SpriteAnimator: "SPRITE_ANIMATION",
    AudioSource: "AUDIO",
    AudioOneShot: "AUDIO",
    AudioListener: "AUDIO",
    TweenPosition: "TWEEN_POSITION",
    TweenScale: "TWEEN_SCALE",
    TweenRotation: "TWEEN_ROTATION",
    TweenSpriteTint: "TWEEN_SPRITE_TINT",
    TweenSpriteOpacity: "TWEEN_SPRITE_OPACITY",
    TweenUiOffset: "TWEEN_UI_OFFSET",
    TweenUiImageOpacity: "TWEEN_UI_IMAGE_OPACITY",
    TweenUiImageTint: "TWEEN_UI_IMAGE_TINT",
    NetworkConnection: "NETWORK",
    Ghost: "NETWORK",
    NetworkTileMap: "NETWORK NETWORK_TILE_MAP",
    GhostOwner: "NETWORK",
    ItemContainer: "ITEM",
    WornItems: "ITEM",
    ShownItem: "NETWORK",
    ActionInput: "NETWORK",
    LagCompensated: "LAG_COMPENSATION",
    Camera: "",
    Sprite: "",
    UiText: "",
    UiImage: "",
    Velocity: "",
};
const LISTS_IN_ORDER = "PHYSICS CAPSULE_COLLIDER RIGID_BODY ANGULAR_MOTION PAN_CAMERA FLY_CAMERA UI_INPUT UI_SCROLL_LAYOUT UI_SCREEN_FIT UI_BUTTON UI_TOGGLE UI_SLIDER UI_NUMBER_FIELD UI_VECTOR_FIELD "
    + "UI_POPUP UI_COLOR_FIELD UI_DROPDOWN UI_MODAL UI_TOOLTIP UI_GRID UI_TOAST UI_TEXT_AREA UI_RICH_TEXT UI_LIST UI_TREE_VIEW UI_DRAG_DROP UI_MENU UI_SPLIT UI_TABS UI_DOCK UI_FOLDOUT UI_PICKER UI_BIND_BUTTON TILE_MAP TILE_COLLIDER TILE_PATH COLLIDER_PATH PATH_FOLLOW SPRITE_ANIMATION AUDIO "
    + "TWEEN_POSITION TWEEN_SCALE TWEEN_ROTATION TWEEN_SPRITE_TINT TWEEN_SPRITE_OPACITY TWEEN_UI_OFFSET TWEEN_UI_IMAGE_OPACITY TWEEN_UI_IMAGE_TINT GAMEPAD NETWORK NETWORK_TILE_MAP ITEM LAG_COMPENSATION";
const LISTS_BY_RESOURCE: Readonly<Record<string, string>> = {
    AudioMixer: "AUDIO",
    GamepadSettings: "GAMEPAD",
    GamepadLayouts: "GAMEPAD",
    TouchControls: "TOUCH_CONTROL",
    NetworkSettings: "NETWORK",
    ItemKinds: "ITEM",
    PhysicsSettings: "",
};
const LISTS_BY_CODE_NAME: Readonly<Record<string, Readonly<Record<string, string>>>> = {
    "audio": {AudioOneShot: "AUDIO", AudioSource: "AUDIO"},
    "audio/music": {MusicPlayer: "AUDIO MUSIC_PLAYER"},
    "hostWindow": {HostWindow: "HOST_WINDOW"},
    "hostedWorlds": {startHostedWorld: "TASK HOSTED_WORLD", HostedWorldTask: "TASK HOSTED_WORLD", HostedWorldView: "UI_INPUT TASK HOSTED_WORLD HOSTED_WORLD_VIEW"},
    "items": {ItemKinds: "ITEM", ItemContainer: "ITEM", ItemStack: ""},
    "input": {Gamepads: "GAMEPAD", TouchControls: "TOUCH_CONTROL", LastInputDevice: "LAST_INPUT_DEVICE", lastInputDeviceOf: "LAST_INPUT_DEVICE", Input: "", InputDevice: ""},
    "network": {NetworkClient: "NETWORK", NetworkServer: "NETWORK", ActionInput: "NETWORK", GhostOwner: "NETWORK", LagCompensated: "LAG_COMPENSATION", LagCompensatedPosition: "", lagCompensatedPositionOf: ""},
    "physics": {BoxCollider: "PHYSICS", ContactEvents: "PHYSICS", PhysicsCasts: "PHYSICS"},
    "scene": {startSceneLoad: "TASK", SceneLoadTask: "TASK"},
    "tasks": {startTask: "TASK", TaskComponent: "TASK"},
    "translation": {LocalPosition: ""},
    "ui": {UiEvents: "UI_INPUT", UiTextField: "UI_INPUT", UiPopup: "UI_INPUT UI_POPUP", UiScreenFit: "UI_SCREEN_FIT", openUiContextMenu: "UI_INPUT UI_POPUP UI_TOOLTIP UI_MENU", menuItem: "", UiText: ""},
};

function sceneNaming(...componentNames: readonly string[]): string {
    return sceneText({name: "thing", components: Object.fromEntries(componentNames.map(name => [name, {}]))});
}

function sceneWithResource(name: string, fields: object = {}): string {
    return JSON.stringify({...JSON.parse(sceneText()), resources: {[name]: fields}});
}

function codeNaming(entryPoint: string, name: string): string {
    return `import {${name}} from "@jsengine/engine/${entryPoint}";\nexport const USED = ${name};\n`;
}

function schemasOf(files: ProjectFiles, manifest?: object): GeneratorOutput {
    return withProject(files, project => SCHEMAS_GENERATOR.generate(project.sources()), manifest);
}

function schemaEntries(files: ProjectFiles, manifest?: object): string[] {
    return entriesIn(sourceOf(schemasOf(files, manifest), GENERATED_SCHEMAS_FILE));
}

function passesOf(backend: "cells" | "pixels" | "gpu", files: ProjectFiles, manifest?: object): string[] {
    return withProject(files, project => entriesIn(sourceOf(SYSTEMS_GENERATOR.generate(project.sources()), generatedBackendSystemsFile(backend))), manifest);
}

function entriesIn(source: string): string[] {
    return [...source.matchAll(LISTED_ENTRY)].map(match => match[1]);
}

function listsOf(files: ProjectFiles): string {
    return withProject(files, project => [...sourceOf(SYSTEMS_GENERATOR.generate(project.sources()), GENERATED_SYSTEMS_FILE).matchAll(SYSTEM_LIST)].map(match => match[1]).join(" "));
}

function listsOfEach(expected: Readonly<Record<string, string>>, filesNaming: (name: string) => ProjectFiles): Record<string, string> {
    return Object.fromEntries(Object.keys(expected).map(name => [name, listsOf(filesNaming(name))]));
}

describe("reachable engine and backend schemas", () => {
    test("the schema list holds the engine types the project's files name, with the asset types their fields load", () => {
        expect(schemaEntries({[SCENE_FILE]: sceneNaming("Camera", "Sprite")})).toEqual(["SPRITE_IMAGE_ASSET_TYPE_ENTRY", "CAMERA_SCHEMA_ENTRY", "SPRITE_SCHEMA_ENTRY"]);
        expect(schemaEntries({[CODE_FILE]: codeNaming("rendering/3d", "RenderMesh")})).toEqual(["MESH_ASSET_TYPE_ENTRY", "RENDER_MESH_SCHEMA_ENTRY"]);
    });

    test("each host lists its own backend's named settings and carries the other backends' type names", () => {
        const schemas = schemasOf({[SCENE_FILE]: sceneNaming("SpriteCellPassSettings", "SpritePixelPassSettings")});
        const cells = sourceOf(schemas, generatedBackendSchemasFile("cells")), gpu = sourceOf(schemas, generatedBackendSchemasFile("gpu"));
        expect(entriesIn(cells).includes("SPRITE_CELL_PASS_SETTINGS_SCHEMA_ENTRY")).toBe(true);
        expect([cells.includes(`"SpritePixelPassSettings"`), cells.includes(`"SpriteCellPassSettings"`)]).toEqual([true, false]);
        expect(entriesIn(gpu).includes("SPRITE_PIXEL_PASS_SETTINGS_SCHEMA_ENTRY")).toBe(true);
        expect([gpu.includes(`"MeshPixelPassSettings"`), gpu.includes(`"SpriteCellPassSettings"`)]).toEqual([true, true]);
    });

    test("Random and a widget theme are reachable only when the project's data names them, not when code uses them", () => {
        for (const [type, entryPoint, entry] of [["Random", "math", "RANDOM_SCHEMA_ENTRY"], ["UiButtonTheme", "ui", "UI_BUTTON_THEME_SCHEMA_ENTRY"]]) {
            const byCode = schemaEntries({[CODE_FILE]: codeNaming(entryPoint, type)});
            const byAsset = schemaEntries({[DATA_ASSET_FILE]: dataAssetText(type, {})});
            const byManifest = schemaEntries({}, {name: "Reach", resources: [{type, path: DATA_ASSET_FILE}]});
            expect([type, byCode.includes(entry), byAsset.includes(entry), byManifest.includes(entry)]).toEqual([type, false, true, true]);
        }
    });

    test("the keep list makes a type reachable, and a kept name nothing provides is a warning", () => {
        const manifest = {name: "Reach", keep: ["PointLight", "spriteImage", "Nothing"]};
        expect(schemaEntries({}, manifest)).toEqual(["SPRITE_IMAGE_ASSET_TYPE_ENTRY", "POINT_LIGHT_SCHEMA_ENTRY"]);
        expect(schemasOf({}, manifest).warnings).toEqual([`keep: "Nothing" ${UNMATCHED_KEEP_WARNING}; remove it from ${PROJECT_MANIFEST_FILE}`]);
    });

    test("a type the project's data names that no schema provides is a warning naming the file", () => {
        expect(schemasOf({[SCENE_FILE]: sceneNaming("Phantom")}).warnings).toEqual([`${SCENE_FILE} names "Phantom", ${UNKNOWN_DATA_TYPE_WARNING}`]);
    });

    test("a context menu the project's code opens brings the menu schema, though no class is named", () => {
        expect(schemaEntries({[CODE_FILE]: codeNaming("ui", "openUiContextMenu")}).includes("UI_MENU_SCHEMA_ENTRY")).toBe(true);
    });
});

describe("reachable render passes", () => {
    test("a project whose code shows a hosted world gets the passes that draw the view", () => {
        expect(passesOf("pixels", {[CODE_FILE]: codeNaming("hostedWorlds", "HostedWorldView")})).toEqual(["...PIXELS_UI_PASSES", "...PIXELS_UI_WORLD_VIEW_PASSES"]);
    });

    test("a backend creates only the passes whose types the project names, in the standard order", () => {
        expect(passesOf("pixels", {[SCENE_FILE]: sceneNaming("Sprite", "TextSprite")})).toEqual(["...PIXELS_SPRITE_PASSES", "...PIXELS_WORLD_TEXT_PASSES"]);
        const files = {[SCENE_FILE]: sceneNaming("Sprite", "TextSprite", "RenderMesh"), [PREFAB_FILE]: sceneNaming("UiText")};
        expect(passesOf("cells", files)).toEqual(["...CELLS_MESH_PASSES", "...CELLS_SPRITE_PASSES", "...CELLS_WORLD_TEXT_PASSES", "...CELLS_UI_PASSES"]);
        expect(passesOf("gpu", files)).toEqual(["...GPU_MESH_PASSES", "...GPU_SPRITE_PASSES", "...GPU_WORLD_TEXT_PASSES", "...GPU_UI_PASSES"]);
    });

    test("any one UI node type or a splash brings the UI passes, root settings alone do not, and a world view brings its gpu pass too", () => {
        expect(passesOf("pixels", {[SCENE_FILE]: sceneNaming("UiLayout")})).toEqual(["...PIXELS_UI_PASSES"]);
        expect(passesOf("cells", {[SCENE_FILE]: sceneNaming("UiSortOrder", "UiDisplaySettings")})).toEqual([]);
        expect(passesOf("gpu", {[SCENE_FILE]: sceneNaming("UiWorldView")})).toEqual(["...GPU_UI_PASSES", "...GPU_UI_WORLD_VIEW_PASSES"]);
        expect(passesOf("cells", {}, {name: "Reach", splash: true})).toEqual(["...CELLS_UI_PASSES"]);
    });

    test("a splash brings the camera and UI schemas it draws with", () => {
        const entries = schemaEntries({}, {name: "Reach", splash: true});
        expect(["CAMERA_SCHEMA_ENTRY", "UI_TEXT_SCHEMA_ENTRY", "UI_IMAGE_SCHEMA_ENTRY", "SPRITE_IMAGE_ASSET_TYPE_ENTRY"].filter(name => !entries.includes(name))).toEqual([]);
    });
});

describe("reachable engine system lists", () => {
    test("each component in a scene or prefab brings its own systems and those they need, and nothing else", () => {
        expect(listsOfEach(LISTS_BY_COMPONENT, name => ({[PREFAB_FILE]: sceneNaming(name)}))).toEqual({...LISTS_BY_COMPONENT});
    });

    test("a project with every component gets each list once, in the engine's order", () => {
        expect(listsOf({[SCENE_FILE]: sceneNaming(...Object.keys(LISTS_BY_COMPONENT).reverse())})).toBe(LISTS_IN_ORDER);
    });

    test("each resource in a scene or a data asset brings its systems", () => {
        expect(listsOfEach(LISTS_BY_RESOURCE, name => ({[SCENE_FILE]: sceneWithResource(name)}))).toEqual({...LISTS_BY_RESOURCE});
        expect(listsOfEach(LISTS_BY_RESOURCE, name => ({[DATA_ASSET_FILE]: dataAssetText(name, {})}))).toEqual({...LISTS_BY_RESOURCE});
    });

    test("each engine class or function the project's code names brings its systems", () => {
        for (const [entryPoint, expected] of Object.entries(LISTS_BY_CODE_NAME)) {
            expect([entryPoint, listsOfEach(expected, name => ({[CODE_FILE]: codeNaming(entryPoint, name)}))]).toEqual([entryPoint, {...expected}]);
        }
    });

    test("an InputMap brings the gamepad systems only when it binds a pad button or axis", () => {
        const lists = (binding: object) => {
            const fields = {actions: [KEY_ACTION, {...KEY_ACTION, name: "jump", ...binding}]};
            return [listsOf({[DATA_ASSET_FILE]: dataAssetText("InputMap", fields)}), listsOf({[SCENE_FILE]: sceneWithResource("InputMap", fields)})];
        };
        expect(lists({gamepadButtons: ["South"]})).toEqual(["GAMEPAD", "GAMEPAD"]);
        expect(lists({gamepadAxes: [{axis: "LeftX", direction: "Negative", threshold: HALF_DEFLECTION}]})).toEqual(["GAMEPAD", "GAMEPAD"]);
        expect(lists({gamepadButtons: [], gamepadAxes: []})).toEqual(["", ""]);
    });

    test("a co-op menu's button brings quick play only when it is a QUICK PLAY button, in a prefab or a scene, and so does code that names it", () => {
        const buttonIn = (file: string, action: string) => listsOf({[file]: sceneText({name: "label", components: {UiText: {}}}, {name: "button", components: {CoopMenuButton: {action}}})});
        expect([PREFAB_FILE, SCENE_FILE].flatMap(file => ["Host", "QuickPlay"].map(action => buttonIn(file, action)))).toEqual(["", "QUICK_PLAY", "", "QUICK_PLAY"]);
        const byCode = {quickPlay: "QUICK_PLAY", joinMatch: "QUICK_PLAY", isQuickPlayOffered: "QUICK_PLAY", inviteLinkOf: "", choosesCoopMode: ""};
        expect(listsOfEach(byCode, name => ({[CODE_FILE]: codeNaming("coop", name)}))).toEqual(byCode);
    });

    test("a particle effect brings the systems, passes and asset types of pictures or meshes only when a layer shows them", () => {
        const broughtBy = (...layers: {[field: string]: {path: string} | boolean}[]) => {
            const files = {[DATA_ASSET_FILE]: dataAssetText("ParticleEffect", {layers})};
            return {lists: listsOf(files), passes: passesOf("pixels", files), assetTypes: schemaEntries(files).filter(entry => entry.endsWith("_ASSET_TYPE_ENTRY"))};
        };
        const picture = {image: {path: "spark.sprite.txt"}}, mesh = {mesh: {path: "spark.obj"}};
        expect(broughtBy(picture)).toEqual({lists: "PARTICLE PARTICLE_SPRITE", passes: ["...PIXELS_SPRITE_PASSES"], assetTypes: ["SPRITE_IMAGE_ASSET_TYPE_ENTRY"]});
        expect(broughtBy(mesh)).toEqual({lists: "PARTICLE PARTICLE_MESH", passes: ["...PIXELS_MESH_PASSES"], assetTypes: ["MESH_ASSET_TYPE_ENTRY"]});
        expect(broughtBy({...picture, facesCamera: true})).toEqual({lists: "PARTICLE PARTICLE_MESH", passes: ["...PIXELS_MESH_PASSES"], assetTypes: ["SPRITE_IMAGE_ASSET_TYPE_ENTRY"]});
        expect(broughtBy(picture, mesh).lists).toBe("PARTICLE PARTICLE_SPRITE PARTICLE_MESH");
    });

    test("a tile set brings what draws tile maps, so that the first map made from it shows before it is saved", () => {
        const files = {[DATA_ASSET_FILE]: dataAssetText("TileSet", {image: {path: "tiles.sprite.txt"}})};
        expect(listsOf(files)).toBe("TILE_MAP");
    });

    test("a bound UiFonts asset brings its schema and the font file type, which no other project gets", () => {
        const fonts = {[DATA_ASSET_FILE]: dataAssetText("UiFonts", {text: {family: "Body", files: [{file: {path: "fonts/body.woff2"}}]}})};
        const fontEntries = (manifest: object, files: ProjectFiles = {}) => schemaEntries(files, manifest).filter(entry => entry.includes("FONT"));
        expect(fontEntries({name: "Typeset", resources: [{type: "UiFonts", path: DATA_ASSET_FILE}]}, fonts).sort()).toEqual(["FONT_FILE_ASSET_TYPE_ENTRY", "UI_FONTS_SCHEMA_ENTRY"]);
        expect(fontEntries({name: "Plain", keep: ["UiText", "UiRichText"]})).toEqual([]);
    });
});
