import {join} from "path";
import {
    ADD_COMPONENT_CHOICE_HOOK,
    ADD_COMPONENT_HOOK,
    ANIMATION_CLIP_CHOICE_HOOK,
    ANIMATION_CLIP_HOOK,
    ANIMATION_PLAYBACK_HOOK,
    ANIMATION_PREVIEW_HOOK,
    AUDIO_CLIP_PANE_HOOK,
    AUDIO_COUNTS_HOOK,
    AUDIO_PRELOAD_HOOK,
    AUDIO_PREVIEW_HOOK,
    BUILD_ACTION_HOOK,
    BUILD_TARGET_HOOK,
    BUILD_TARGET_STATE_HOOK,
    CHOICE_HOOK,
    CHOICE_POPUP_HOOK,
    CHOICE_VALUE_HOOK,
    COMMAND_HOOK,
    COMMAND_PALETTE_HOOK,
    COMMAND_PALETTE_SEARCH_HOOK,
    CONSOLE_ACTION_HOOK,
    CONSOLE_ENTRY_HOOK,
    CONSOLE_EXPANDER_HOOK,
    CONSOLE_LEVEL_HOOK,
    CONSOLE_REPEAT_HOOK,
    CONSOLE_SEARCH_HOOK,
    CONSOLE_STACK_HOOK,
    CURVE_EDITOR_HOOK,
    CURVE_KEY_POINT_AXIS_SEPARATOR,
    CURVE_KEY_POINTS_HOOK,
    CURVE_KEY_POINTS_SEPARATOR,
    CURVE_PRESET_HOOK,
    DATA_ASSET_DIRTY_HOOK,
    DATA_ASSET_FIELDS_HOOK,
    DATA_ASSET_HOOK,
    DATA_ASSETS_ACTION_HOOK,
    DOCK_PANEL_HOOK,
    DOCK_STACK_HOOK,
    DOCK_TAB_CLOSE_HOOK,
    DOCK_TAB_HOOK,
    DOCK_WINDOW_HOOK,
    DROPDOWN_HOOK,
    EDITOR_MENU_IDS,
    EDITOR_TITLE_HOOK,
    EDITOR_VIEWPORT_HOOK,
    FIELD_INPUT_HOOK,
    HIERARCHY_ENTITY_HOOK,
    HISTORY_STATE_HOOK,
    HISTORY_STEP_HOOK,
    hookSelector,
    INPUT_MAP_ACTION_HOOK,
    INPUT_MAP_ADD_HOOK,
    INPUT_MAP_BINDING_HOOK,
    INPUT_MAP_CREATE_HOOK,
    INPUT_MAP_PATH_HOOK,
    INSPECTOR_COMPONENT_HOOK,
    INSPECTOR_FIELD_HOOK,
    INSPECTOR_SYSTEM_HOOK,
    INSPECTOR_SYSTEMS_TOGGLE_HOOK,
    MENU_HOOK,
    MODAL_HOOK,
    MODAL_INPUT_HOOK,
    NETWORK_CONNECTED_HOOK,
    NETWORK_SESSION_HOOK,
    NETWORK_SETTING_HOOK,
    POPUP_MENU_HOOK,
    PREFAB_BREADCRUMB_HOOK,
    PROJECT_ITEM_HOOK,
    PROJECT_SETTINGS_ACTION_HOOK,
    PROJECT_SETTINGS_TAB_HOOK,
    RECENT_PROJECT_HOOK,
    SCHEMA_ACTION_HOOK,
    SCHEMA_KEY_HOOK,
    SCENE_BOUNDS_HOOK,
    SCENE_CAMERA_HOOK,
    SCENE_FRAMES_HOOK,
    SCENE_INFO_SOURCE_HOOK,
    SCENE_OVERLAY_HOOK,
    SCENE_VIEWS_HOOK,
    SCENE_TAB_CLOSE_HOOK,
    SCENE_TAB_HOOK,
    SETTINGS_ACTION_HOOK,
    SETTINGS_RESOURCE_HOOK,
    START_ACTION_HOOK,
    START_MESSAGE_ACTION_HOOK,
    SUBMENU_HOOK,
    TOOLBAR_HOOK,
} from "../project/editorUiHooks";
import type {AudioCounts, AudioPreviewState, CurveEditorKind, EditorMenuId, InputMapAddKind, ModalKind, ProjectSettingsAction, SceneInfoSource, SchemaAction, SettingsAction} from "../project/editorUiHooks";
import {STARTER_SCENE_FILE} from "../project/projectTemplate";
import {PROJECT_API_PREFIX, PROJECT_QUERY_PARAMETER, projectApiUrl, projectFileRoute} from "../project/projectServerApi";
import {DEFAULT_GAMEPAD_AXIS_THRESHOLD} from "../../engine/input/inputMap";
import {clientViewId, FIRST_CLIENT, FIRST_SCENE_VIEW} from "../project/dockPanelIds";
import type {DockPanelId, SceneViewId} from "../project/dockPanelIds";
import {DOCK_LAYOUT_STORAGE_KEY} from "../project/dockWindows";
import {MAIN_DOCK_WINDOW} from "../../engine/ui/dock/dockLayout";
import type {DockBounds} from "../../engine/ui/dock/dockLayout";
import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {SPRITE_ANIMATION_FILE_FORMAT, SPRITE_ANIMATION_FILE_VERSION} from "../../engine/animation/spriteAnimationFile";
import {TEXT_ANIMATION_FILE_FORMAT, TEXT_ANIMATION_FILE_VERSION} from "../../engine/animation/textAnimationFile";
import {SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION} from "../../engine/rendering/2d/spritePatternFile";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../../engine/scene/sceneDocument";
import type {SmokeFlow, SmokeHost, SmokeViewport, SmokeWindowPage} from "./smokeFlows";
import type {SmokeModifier} from "./smokeInput";
import {SmokeFailure} from "./smokeUi";
import type {SmokeElementPoint, SmokeUi} from "./smokeUi";

interface TemplateCommand {
    readonly command: string;
    readonly name: string;
}

interface SmokeProject {
    readonly folder: string;
    readonly name: string;
}

interface CreatedEntity {
    readonly template: TemplateCommand;
    readonly rowsBefore: number;
}

interface ScenePickView {
    readonly page: SmokeUi;
    readonly overlay: string;
    readonly view: SceneViewId;
}

interface ViewportFit {
    readonly viewportWidth: number;
    readonly viewportHeight: number;
    readonly canvasWidth: number;
    readonly canvasHeight: number;
}

interface GameInputProbe {
    readonly keyboard: boolean;
    readonly pointer: boolean;
    readonly commandChords: number;
}

const POPUP = hookSelector(POPUP_MENU_HOOK);
const PALETTE = hookSelector(COMMAND_PALETTE_HOOK);
const PALETTE_SEARCH = `${PALETTE} ${hookSelector(COMMAND_PALETTE_SEARCH_HOOK)}`;
const PALETTE_COMMANDS = `${PALETTE} ${hookSelector(COMMAND_HOOK)}`;
const PALETTE_HIGHLIGHTED = `${PALETTE_COMMANDS}[aria-selected="true"]`;
const TOOLBAR = hookSelector(TOOLBAR_HOOK);
const DOCK_STACK = hookSelector(DOCK_STACK_HOOK);
const ENTITY_ROWS = `${hookSelector(DOCK_PANEL_HOOK, "hierarchy")} ${hookSelector(HIERARCHY_ENTITY_HOOK)}`;
const SELECTED_ENTITY_ROWS = `${ENTITY_ROWS}[aria-selected="true"]`;
const SCENE_TABS = hookSelector(SCENE_TAB_HOOK);
const ACTIVE_SCENE_TAB = `${SCENE_TABS}[aria-selected="true"]`;
const PREFAB_BREADCRUMB = hookSelector(PREFAB_BREADCRUMB_HOOK);
const CHOICE_POPUP = hookSelector(CHOICE_POPUP_HOOK);
const EDITOR_TITLE = hookSelector(EDITOR_TITLE_HOOK);
const PAGE_STATE_SCRIPT = "document.documentElement.dataset.editorState ?? null";
const READY_STATE = "ready";
const START_STATE = "start";
const OPEN_PROJECT_BUTTON = hookSelector(START_ACTION_HOOK, "open");
const CREATE_PROJECT_BUTTON = hookSelector(START_MESSAGE_ACTION_HOOK, "createProject");
const RECENT_PROJECTS = hookSelector(RECENT_PROJECT_HOOK);
const SMOKE_PROJECT_NAME = "Smoke Project";
const BROKEN_PREFAB_FILE = "Broken.prefab.json";
const BROKEN_PREFAB_TEXT = "{\"format\": \"jsengine-scene\", \"entities\": [";
const FAILED_LOAD_TEXT = "\"loadScene\" failed";
const STACK_FRAME = /^\s*at /m;
const ARIA_EXPANDED = "aria-expanded";
const ARIA_SELECTED = "aria-selected";
const ARIA_PRESSED = "aria-pressed";
const ARIA_CHECKED = "aria-checked";
const TRUE_TEXT = "true";
const FALSE_TEXT = "false";
const NO_SUCH_COMMAND_TEXT = "zqxj no such command";
const INSPECTOR_QUERY = "Inspector";
const PALETTE_MIN_COMMANDS = 10;
const DEFAULT_SHOWN_PANELS: readonly DockPanelId[] = ["hierarchy", "scene", "game", "inspector", "project"];
const FIELDS_OPEN_TIMEOUT_MS = 5_000;
const SAVE_WHILE_PLAYING_PRESSES = 3;
const SAVE_WHILE_PLAYING_SEARCH = "saved while editing";
const NO_MATCH_SEARCH = "zqxj no such message";
const PREFERRED_BUILD_TARGET = "terminal";
const BUILD_BUDGET_MS = 180_000;
const BUILD_TIMEOUT_MS = 150_000;
const PROJECT_BUDGET_MS = 180_000;
const PROJECT_OPEN_TIMEOUT_MS = 120_000;
const PREFAB_SUFFIX = ".prefab.json";
const UNDO_CHORD = "Ctrl+Z";
const PALETTE_CHORD = "Ctrl+Shift+P";
const SAVE_CHORD = "Ctrl+S";
const SELECT_ALL_CHORD = "Ctrl+A";
const STEP_UP_CHORD = "ArrowUp";
const ESCAPE_CHORD = "Escape";
const ENTER_CHORD = "Enter";
const BACKSPACE_CHORD = "Backspace";
const TAB_CHORD = "Tab";
const DISABLED_ATTRIBUTE = "disabled";
const TITLE_ATTRIBUTE = "title";
const MOVE_SNAP_SUBMENU = "snap.move3d";
const CREATE_SUBMENU = "create";
const DATA_ASSET_SUBMENU = "createDataAsset";
const COMMANDS = {
    undo: "edit.undo",
    redo: "edit.redo",
    undoHistory: "edit.undoHistory",
    keyboardShortcuts: "help.keyboardShortcuts",
    showInspector: "window.inspector",
    resetLayout: "window.resetLayout",
    floatTab: "window.floatTab",
    dockTab: "window.dockTab",
    showConsole: "window.console",
    showDataAssets: "window.assets",
    showNetwork: "window.network",
    pivotCenter: "tools.togglePivotCenter",
    localGlobal: "tools.toggleLocalGlobal",
    moveTool: "tools.move",
    rotateTool: "tools.rotate",
    frameSelected: "edit.frameSelected",
    handTool: "tools.hand",
    addTab: "window.addTab",
    snap: "tools.toggleSnap",
    snapStep: "tools.snapStep",
    play: "play.play",
    pause: "play.pause",
    newScene: "file.newScene",
    openScene: "file.openScene",
    save: "file.save",
    build: "file.build",
    closeProject: "file.closeProject",
    createEmpty: "entity.createEmpty",
    createDataAsset: "assets.createDataAsset",
    createConfigAsset: "assets.createConfigAsset",
    createScript: "assets.createScript",
    openAsset: "assets.open",
    projectSettings: "file.projectSettings",
    importAseprite: "assets.importAseprite",
    previewTweens: "tween.preview",
} as const;
const PATH_SEPARATORS = /[\\/]+/g;
const NORMALIZED_SEPARATOR = "/";
const ENTITY_TEMPLATES: readonly TemplateCommand[] = [
    {command: "entity.createCamera", name: "Camera"},
    {command: "entity.createSprite", name: "Sprite"},
    {command: "entity.createText", name: "Text"},
    {command: "entity.createMesh", name: "Mesh"},
    {command: "entity.createDirectionalLight", name: "Directional Light"},
    {command: "entity.createPointLight", name: "Point Light"},
    {command: "entity.createAmbientLight", name: "Ambient Light"},
];
const TRANSFORM_SYSTEM_NAME = "LocalToWorldSystem";
const INSPECTOR_SYSTEMS_TOGGLE = `${dockPanel("inspector")} ${hookSelector(INSPECTOR_SYSTEMS_TOGGLE_HOOK)}`;
const ROTATED_TEMPLATE: TemplateCommand = {command: "entity.createDirectionalLight", name: "Directional Light"};
const SPRITE_TEMPLATE: TemplateCommand = {command: "entity.createSprite", name: "Sprite"};
const EDITED_PATTERN_ROW = "#";
const CREATED_ASSETS: readonly {readonly command: string, readonly name: string, readonly path: string}[] = [
    {command: "assets.createFolder", name: "Smoke Folder", path: "Smoke Folder"},
    {command: "assets.createScene", name: "Smoke Scene", path: "Smoke Scene.scene.json"},
    {command: "assets.createPrefab", name: "Smoke Prefab", path: "Smoke Prefab.prefab.json"},
];
const CREATED_DATA_ASSET_NAME = "Smoke Data";
const CREATED_DATA_ASSET_PATH = "Smoke Data.asset.json";
const CREATED_SCRIPT_NAME = "SmokeSpin";
const CONFIG_ASSET_TYPE = "SmokeConfig";
const CONFIG_ASSET_PATH = "assets/smokeConfig.asset.json";
const CONFIG_ASSET_KEY = "speed";
const CONFIG_PATH_PROMPT_TITLE = `New ${CONFIG_ASSET_TYPE} config asset`;
const GENERATED_CONFIG_FILE = "generated/config.ts";
const GENERATED_CONFIG_DECLARATIONS: readonly string[] = [`export class ${CONFIG_ASSET_TYPE} extends Resource {`, `public ${CONFIG_ASSET_KEY}: number = 0;`];
const ARIA_LABEL = "aria-label";
const CONFIG_RULES_FILE = "smokeRules.ts";
const CONFIG_RULES_SCRIPT = `import type {${CONFIG_ASSET_TYPE}} from "./generated/config";\n\nexport function smokeSpeed(config: ${CONFIG_ASSET_TYPE}): number {\n    return config.${CONFIG_ASSET_KEY};\n}\n`;
const REMOVED_KEY_DIAGNOSTIC = `${CONFIG_RULES_FILE}:4:19 Property '${CONFIG_ASSET_KEY}' does not exist on type '${CONFIG_ASSET_TYPE}'.`;
const TYPE_ERRORS_STATUS_PREFIX = "The game code has type errors";
const STATUS_SELECTOR = "output.toolbar-status";
const STATUS_TEXT_SCRIPT = `document.querySelector(${JSON.stringify(STATUS_SELECTOR)})?.textContent ?? ""`;
const STATUS_PROBE_PROPERTY = "__smokeStatusTexts";
const RECORD_STATUS_SCRIPT = `(() => {
    const status = document.querySelector(${JSON.stringify(STATUS_SELECTOR)});
    const text = Object.getOwnPropertyDescriptor(Node.prototype, "textContent");
    window.${STATUS_PROBE_PROPERTY} = [];
    Object.defineProperty(status, "textContent", {
        configurable: true,
        get() { return text.get.call(this); },
        set(value) { window.${STATUS_PROBE_PROPERTY}.push(String(value)); text.set.call(this, value); },
    });
    return true;
})()`;
const RECORDED_STATUS_SCRIPT = `(window.${STATUS_PROBE_PROPERTY} ?? [])`;
const CONSOLE_ERRORS = `${hookSelector(DOCK_PANEL_HOOK, "console")} ${hookSelector(CONSOLE_ENTRY_HOOK, "error")}`;
const RECOVERY_ESCAPES = 3;
const AUDIO_GALLERY_NAME = "Audio gallery";
const SOUNDS_FOLDER = "sounds";
const BEEP_CLIP = "sounds/beep.wav";
const HUM_CLIP = "sounds/hum.wav";
const BEEP_CHORD = "Space";
const HUM_CHORD = "M";
const EDIT_MODE_SILENCE_MS = 500;
const NO_LIVE_VOICES = 0;
const PREVIEW_PROBE_PROPERTY = "__smokeAudioPreview";
const PREVIEW_PROBE_SCRIPT = `(window.${PREVIEW_PROBE_PROPERTY} ?? [])`;
const PLAYING_PREVIEW: AudioPreviewState = "playing";
const IDLE_PREVIEW: AudioPreviewState = "idle";
const FAILED_PREVIEW: AudioPreviewState = "failed";
const SCRIPT_EXTENSION = ".ts";
const ENABLED_NUMBER_FIELD = `${hookSelector(FIELD_INPUT_HOOK, "number")}:not(:disabled)`;
const MAIN_DOCK = hookSelector(DOCK_WINDOW_HOOK, MAIN_DOCK_WINDOW);
const FLOATING_DOCK = `${hookSelector(DOCK_WINDOW_HOOK)}:not(${MAIN_DOCK})`;
const MOVED_FLOATING_BOUNDS: DockBounds = {x: 40, y: 40, width: 460, height: 340};
const CONSOLE_WARNINGS = `${hookSelector(DOCK_PANEL_HOOK, "console")} ${hookSelector(CONSOLE_ENTRY_HOOK, "warn")}`;
const POPUP_BLOCKED_TEXT = "could not open";
const BLOCKED_OPEN_PROPERTY = "__smokeUnblockedOpen";
const BLOCK_POPUPS_SCRIPT = `(() => {
    window.${BLOCKED_OPEN_PROPERTY} = window.open;
    window.open = () => null;
    return true;
})()`;
const UNBLOCK_POPUPS_SCRIPT = `(() => {
    if (window.${BLOCKED_OPEN_PROPERTY} !== undefined) window.open = window.${BLOCKED_OPEN_PROPERTY};
    delete window.${BLOCKED_OPEN_PROPERTY};
    return true;
})()`;
const SAVED_FLOATING_BOUNDS_SCRIPT = `(() => {
    try {
        return JSON.parse(localStorage.getItem(${JSON.stringify(DOCK_LAYOUT_STORAGE_KEY)}) ?? "null")?.floating?.[0]?.bounds ?? null;
    } catch {
        return null;
    }
})()`;
const INSPECTOR_TEXT_LINES_FIELD = `${hookSelector(DOCK_PANEL_HOOK, "inspector")} ${hookSelector(FIELD_INPUT_HOOK, "textLines")}`;
const GAME_VIEWPORT = hookSelector(EDITOR_VIEWPORT_HOOK, "game");
const FLOATING_GAME_VIEWPORT = `${FLOATING_DOCK} ${GAME_VIEWPORT}`;
const FLOATING_GAME_CANVAS = `${FLOATING_GAME_VIEWPORT} canvas`;
const GAME_CANVAS = `${GAME_VIEWPORT} canvas`;
const FLOATING_SCENE_OVERLAY = `${FLOATING_DOCK} ${hookSelector(SCENE_OVERLAY_HOOK)}`;
const SCENE_VIEW_ID = "scene";
const GAME_VIEW_ID = "game";
const ADD_TAB_SUBMENU = "addTab";
const SPLIT_DROP_POINT: SmokeElementPoint = {x: 0.9, y: 0.6};
const MIN_VIEWPORT_DRAWN_PIXELS = 1;
const VIEWPORT_DRAW_TIMEOUT_MS = 20_000;
const BASELINE_DRAW_TIMEOUT_MS = 5_000;
const PICK_TIMEOUT_MS = 3_000;
const SCENE_CAMERA_SETTLE_MS = 500;
const GAME_KEY_CHORD = "ArrowRight";
const TOGGLE_MODIFIERS: readonly SmokeModifier[] = ["control"];
const INPUT_PROBE_PROPERTY = "__smokeGameInput";
const INSTALL_INPUT_PROBE_SCRIPT = `(() => {
    const probe = window.${INPUT_PROBE_PROPERTY} = [];
    for (const type of ["keydown", "pointerdown"]) window.addEventListener(type, event => probe.push(event), {capture: true});
    return true;
})()`;
const INPUT_PROBE_SCRIPT = `(() => {
    const probe = window.${INPUT_PROBE_PROPERTY} ?? [];
    const viewport = document.querySelector(${JSON.stringify(GAME_VIEWPORT)});
    const reached = type => probe.some(event => event.type === type && event.defaultPrevented && viewport !== null && viewport.contains(event.target));
    return {keyboard: reached("keydown"), pointer: reached("pointerdown"), commandChords: probe.filter(event => event.type === "keydown" && event.ctrlKey).length};
})()`;
function viewportFitScript(id: string): string {
    return `(() => {
    const viewport = document.querySelector(${JSON.stringify(hookSelector(EDITOR_VIEWPORT_HOOK, id))});
    const canvas = viewport === null ? undefined : [...viewport.querySelectorAll("canvas")].find(canvas => canvas.style.display !== "none");
    if (canvas === undefined) return null;
    const outer = viewport.getBoundingClientRect();
    const inner = canvas.getBoundingClientRect();
    return {viewportWidth: outer.width, viewportHeight: outer.height, canvasWidth: inner.width, canvasHeight: inner.height};
})()`;
}

const LANDSCAPE_FLOATING_BOUNDS: DockBounds = {x: 40, y: 40, width: 1280, height: 720};
const MIN_CANVAS_FILL = 0.9;
const CANVAS_FIT_TOLERANCE_PX = 1;
const PICKABLE_TEMPLATES: readonly TemplateCommand[] = [SPRITE_TEMPLATE, {command: "entity.createMesh", name: "Mesh"}];
const ORTHOGRAPHIC_PICKABLE_TEMPLATES: readonly TemplateCommand[] = [SPRITE_TEMPLATE];
const ORTHOGRAPHIC_CAMERA_PREFIX = "2d ";
const SETTLE_SCRIPT = pauseScript(SCENE_CAMERA_SETTLE_MS);
const OFFSCREEN_FLOATING_BOUNDS: DockBounds = {x: -20_000, y: -20_000, width: 640, height: 400};
const FLOATING_SCENE_FRAMES_SCRIPT = `(() => {
    const frames = document.querySelector(${JSON.stringify(FLOATING_SCENE_OVERLAY)})?.getAttribute(${JSON.stringify(SCENE_FRAMES_HOOK)});
    return frames === null || frames === undefined ? null : Number(frames);
})()`;
const VISIBILITY_STATE_SCRIPT = "document.visibilityState";
const PAGE_CLOCK_SCRIPT = "performance.now()";
const HIDDEN_DOCUMENT: DocumentVisibilityState = "hidden";
const VISIBLE_DOCUMENT: DocumentVisibilityState = "visible";
const NO_FRAMES = 0;
const FRAME_RATE_SAMPLE_MS = 1000;
const MINIMIZED_HOLD_MS = 2000;
const MAX_FRAME_SHARE_WHILE_MINIMIZED = 0.5;
const MIN_FRAMES_TO_JUDGE = 20;
const RESUMED_FRAMES = 3;
const SECOND_SCENE_VIEW: SceneViewId = "scene:2";
const PAN_DRAG_END: SmokeElementPoint = {x: 0.7, y: 0.65};
const CAMERA_STORE_SETTLE_MS = 600;
const PROJECT_SETTINGS = hookSelector(MODAL_HOOK, "projectSettings");
const INPUT_MAP_TAB = "inputMap";
const NETWORK_TAB = "network";
const CLIENT_COUNT_INPUT = `${PROJECT_SETTINGS} ${hookSelector(NETWORK_SETTING_HOOK, "clientCount")}`;
const NETWORK_SETTINGS_TAB = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_TAB_HOOK, NETWORK_TAB)}`;
const DIRTY_TAB_MARKER = "*";
const CLIENT_COUNT_CLEARING_PRESSES = 3;
const MULTIPLAYER_PROJECT_NAME = "Swarm";
const MULTIPLAYER_CLIENTS = 2;
const NO_MULTIPLAYER_CLIENTS = 0;
const CONNECTED_CLIENT_LINES = `${hookSelector(DOCK_PANEL_HOOK, "network")} ${hookSelector(NETWORK_SESSION_HOOK, "client")}[${NETWORK_CONNECTED_HOOK}="true"]`;
const SERVER_SESSION_LINE = `${hookSelector(DOCK_PANEL_HOOK, "network")} ${hookSelector(NETWORK_SESSION_HOOK, "server")}`;
const MULTIPLAYER_CONNECT_TIMEOUT_MS = 60_000;
const MULTIPLAYER_BUDGET_MS = 300_000;
const FIRST_INPUT_ACTION = 0;
const BOUND_PAD_BUTTON = "South";
const BOUND_PAD_STICK = {axis: "LeftX", direction: "Positive", text: "Pad LeftX+"} as const;
const GENERATED_FOLDER_PREFIX = "generated/";
const INPUT_MAP_BUDGET_MS = 300_000;
const GENERATE_TIMEOUT_MS = 90_000;
const GAMEPAD_SYSTEMS_SPREAD = "...GAMEPAD_SYSTEMS,";
const ANIMATION_SHEET_FILE = "SmokeSheet.pattern.json";
const SPRITE_ANIMATION_FILE = "SmokeSprite.spriteanim.json";
const TEXT_ANIMATION_FILE = "SmokeText.textanim.json";
const ANIMATED_SCENE_FILE = "SmokeAnimated.scene.json";
const ANIMATED_ENTITY_NAME = "SmokeAnimated";
const ANIMATED_ENTITY_ID = 1;
const ANIMATION_FRAME_SIZE_PX = 2;
const LOOPING_CLIP = "walk";
const ONCE_CLIP = "hit";
const ADDED_CLIP = "jump";
const FIRST_TEXT_CLIP = "idle";
const SECOND_TEXT_CLIP = "wave";
const FIRST_CLIP_VALUE = "";
const LOOPING_FRAME_MS = 100;
const LONG_ONCE_FRAME_MS = 600_000;
const TEXT_FRAME_MS = 200;
const TEXT_ROW_SEPARATOR = "\n";
const RELOADING_GAME_CODE_TEXT = "Reloading the game code";
const RELOADED_GAME_CODE_TEXT = "Reloaded the game code";
const GAME_RELOAD_TIMEOUT_MS = 120_000;
const RELOAD_QUIET_MS = 3_000;
const NOT_FOUND = -1;
const ANIMATION_SHEET_TEXT = JSON.stringify({
    format: SPRITE_PATTERN_FILE_FORMAT,
    version: SPRITE_PATTERN_FILE_VERSION,
    rows: ["rrgg", "rrgg"],
    palette: [{char: "r", rgb: "#ff0000"}, {char: "g", rgb: "#00ff00"}],
});
const SPRITE_ANIMATION_CLIPS: readonly object[] = [
    {name: LOOPING_CLIP, frames: [0, 1], frameMs: LOOPING_FRAME_MS, loop: "Loop"},
    {name: ONCE_CLIP, frames: [1, 0], frameDurationsMs: [LONG_ONCE_FRAME_MS, LONG_ONCE_FRAME_MS], loop: "Once", flipX: true},
];
const ADDED_SPRITE_ANIMATION_CLIP = {name: ADDED_CLIP, frames: [0], frameMs: LOOPING_FRAME_MS, loop: "Once"};
const TEXT_ANIMATION_FRAMES: readonly (readonly string[])[] = [["(o)", "/|)"], ["(o/", " | "]];
const TEXT_ANIMATION_TEXT = JSON.stringify({
    format: TEXT_ANIMATION_FILE_FORMAT,
    version: TEXT_ANIMATION_FILE_VERSION,
    frames: TEXT_ANIMATION_FRAMES,
    clips: [
        {name: FIRST_TEXT_CLIP, frames: [0], frameMs: TEXT_FRAME_MS, loop: "Loop"},
        {name: SECOND_TEXT_CLIP, frames: [0, 1], frameMs: TEXT_FRAME_MS, loop: "PingPong"},
    ],
});
const ANIMATED_SCENE_TEXT = JSON.stringify({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    entities: [{
        id: ANIMATED_ENTITY_ID,
        name: ANIMATED_ENTITY_NAME,
        enabled: true,
        components: {
            LocalPosition: {xyz: [0, 0, 0]},
            Sprite: {image: null, tint: "#ffffff", opacity: 1},
            SpriteAnimator: {animation: {path: SPRITE_ANIMATION_FILE}, clip: FIRST_CLIP_VALUE, speed: 1, playing: true, timeMs: 0},
        },
    }],
});
const ASEPRITE_JSON_FILE = "SmokeAseprite.json";
const ASEPRITE_SHEET_FILE = "SmokeAsepriteSheet.pattern.json";
const ASEPRITE_ANIMATION_FILE = "SmokeAseprite.spriteanim.json";
const ASEPRITE_CLIP = "blink";
const ASEPRITE_FRAME_COUNT = 2;
const ASEPRITE_FRAME_MS = 150;
const ASEPRITE_JSON_TEXT = JSON.stringify({
    frames: Array.from({length: ASEPRITE_FRAME_COUNT}, (_, index) => ({
        frame: {x: index * ANIMATION_FRAME_SIZE_PX, y: 0, w: ANIMATION_FRAME_SIZE_PX, h: ANIMATION_FRAME_SIZE_PX},
        rotated: false,
        trimmed: false,
        spriteSourceSize: {x: 0, y: 0, w: ANIMATION_FRAME_SIZE_PX, h: ANIMATION_FRAME_SIZE_PX},
        sourceSize: {w: ANIMATION_FRAME_SIZE_PX, h: ANIMATION_FRAME_SIZE_PX},
        duration: ASEPRITE_FRAME_MS,
    })),
    meta: {
        app: "https://www.aseprite.org/",
        image: ASEPRITE_SHEET_FILE,
        size: {w: ASEPRITE_FRAME_COUNT * ANIMATION_FRAME_SIZE_PX, h: ANIMATION_FRAME_SIZE_PX},
        frameTags: [{name: ASEPRITE_CLIP, from: 0, to: ASEPRITE_FRAME_COUNT - 1, direction: "pingpong"}],
    },
});
const INSPECTOR_PANEL = hookSelector(DOCK_PANEL_HOOK, "inspector");
const INSPECTOR_SPRITE_STAGE = `${INSPECTOR_PANEL} canvas${hookSelector(ANIMATION_PREVIEW_HOOK, "sprite")}`;
const INSPECTOR_TEXT_STAGE = `${INSPECTOR_PANEL} pre${hookSelector(ANIMATION_PREVIEW_HOOK, "text")}`;
const INSPECTOR_PLAYBACK = `${INSPECTOR_PANEL} ${hookSelector(ANIMATION_PLAYBACK_HOOK)}`;
const SPRITE_ANIMATOR_CLIP_CHOICE = `${INSPECTOR_PANEL} select${hookSelector(ANIMATION_CLIP_CHOICE_HOOK, "SpriteAnimator")}`;
const PLAYING_STATE = "playing";
const PAUSED_STATE = "paused";
const DISCARD_CHANGES_TITLE = "Don't save";
const DISCARD_CHANGES_BUTTON = `${hookSelector(MODAL_HOOK, "choice")} button[title=${JSON.stringify(DISCARD_CHANGES_TITLE)}]`;
const SPRITE_STAGE_SIZE_SCRIPT = `(() => {
    const canvas = document.querySelector(${JSON.stringify(INSPECTOR_SPRITE_STAGE)});
    return canvas === null ? null : {width: canvas.width, height: canvas.height};
})()`;
const CLIP_CHOICE_VALUES_SCRIPT = `[...(document.querySelector(${JSON.stringify(SPRITE_ANIMATOR_CLIP_CHOICE)})?.options ?? [])].map(option => option.value)`;
const CLIP_CHOICE_VALUE_SCRIPT = `document.querySelector(${JSON.stringify(SPRITE_ANIMATOR_CLIP_CHOICE)})?.value ?? null`;
const EMPTY_ENTITY_NAME = "Entity";
const TWEEN_TYPE = "TweenPosition";
const TWEEN_CURVE_TYPE = "TweenPositionCurve";
const TWEEN_TO_X_TEXT = "6";
const TWEEN_DURATION_MS_TEXT = "1500";
const CURVE_EASE = "Curve";
const LINEAR_EASE = "Linear";
const NUMBER_FIELD_INPUT = hookSelector(FIELD_INPUT_HOOK, "number");
const ADD_COMPONENT_CHOICES = `${hookSelector(DOCK_PANEL_HOOK, "inspector")} ${hookSelector(ADD_COMPONENT_CHOICE_HOOK)}`;
const CURVE_TWEEN_TYPE = "TweenSpriteTint";
const CURVE_COMPANION_TYPE = "TweenSpriteTintCurve";
const CURVE_FIELD_KEY = "curve";
const CURVE_FIELD_EDITOR: CurveEditorKind = "field";
const CURVE_PRESET = "Ease In";
const LINEAR_CURVE_KEY_NUMBERS: readonly number[] = [0, 0, 1, 1, 1, 1, 1, 1];
const EASE_IN_CURVE_KEY_NUMBERS: readonly number[] = [0, 0, 0, 0, 1, 1, 2, 2];
const LINEAR_CURVE_KEY_COUNT = 2;
const LAST_CURVE_KEY_VALUE_INDEX = 5;
const LINEAR_CURVE_END_VALUE = 1;
const CURVE_KEY_DRAG_DOWN_FRACTION = 0.3;
const MAX_CURVE_DRAG_END_FRACTION = 0.95;
const ADDABLE_RESOURCE_CANDIDATES: readonly string[] = ["PhysicsSettings", "NetworkSettings", "GamepadSettings"];
const RESOURCE_CHOICES = `${CHOICE_POPUP} ${hookSelector(CHOICE_VALUE_HOOK)}`;
const RESOURCE_CHOICE_VALUES_SCRIPT = `[...document.querySelectorAll(${JSON.stringify(RESOURCE_CHOICES)})].map(item => item.getAttribute(${JSON.stringify(CHOICE_VALUE_HOOK)}))`;

function pauseScript(ms: number): string {
    return `new Promise(resolve => setTimeout(() => resolve(true), ${ms}))`;
}

function menuButton(menu: EditorMenuId): string {
    return hookSelector(MENU_HOOK, menu);
}

function popupCommand(command: string): string {
    return `${POPUP} ${hookSelector(COMMAND_HOOK, command)}`;
}

function popupSubmenu(id: string): string {
    return `${POPUP} ${hookSelector(SUBMENU_HOOK, id)}`;
}

function toolbarCommand(command: string): string {
    return `${TOOLBAR} ${hookSelector(COMMAND_HOOK, command)}`;
}

function dockPanel(panel: DockPanelId): string {
    return hookSelector(DOCK_PANEL_HOOK, panel);
}

function dockTab(panel: DockPanelId): string {
    return hookSelector(DOCK_TAB_HOOK, panel);
}

function sameStackScript(first: DockPanelId, second: DockPanelId): string {
    const stackOf = (panel: DockPanelId): string => `document.querySelector(${JSON.stringify(dockTab(panel))})?.closest(${JSON.stringify(DOCK_STACK)})`;
    return `(() => {
        const first = ${stackOf(first)};
        return first !== null && first !== undefined && first === ${stackOf(second)};
    })()`;
}

function modal(kind: ModalKind): string {
    return hookSelector(MODAL_HOOK, kind);
}

function sceneTab(key: string): string {
    return hookSelector(SCENE_TAB_HOOK, key);
}

function projectItem(path: string): string {
    return `${dockPanel("project")} ${hookSelector(PROJECT_ITEM_HOOK, path)}`;
}

function samePath(a: string, b: string): boolean {
    const normalized = (path: string): string => path.replace(PATH_SEPARATORS, NORMALIZED_SEPARATOR).toLowerCase();
    return normalized(a) === normalized(b);
}

async function pageState(ui: SmokeUi): Promise<string | null> {
    return await ui.read<string | null>(PAGE_STATE_SCRIPT);
}

async function waitForPageState(ui: SmokeUi, state: string, timeoutMs?: number): Promise<void> {
    let seen: string | null = null;
    await ui.waitFor(`the editor page to be ${state}`, async () => (seen = await pageState(ui)) === state, timeoutMs).catch(error => {
        throw new SmokeFailure(`${error instanceof Error ? error.message : String(error)}; it was ${String(seen)}`);
    });
}

async function openMenu(ui: SmokeUi, menu: EditorMenuId): Promise<void> {
    await ui.click(menuButton(menu), `the ${menu} menu`);
    await ui.waitForVisible(POPUP, `the ${menu} menu popup`);
}

async function closeMenus(ui: SmokeUi): Promise<void> {
    await ui.press(ESCAPE_CHORD);
    await ui.waitForNone(POPUP, "the popup menu");
}

async function runFromMenu(ui: SmokeUi, menu: EditorMenuId, command: string, submenus: readonly string[] = []): Promise<void> {
    await openMenu(ui, menu);
    for (const submenu of submenus) await ui.click(popupSubmenu(submenu), `the ${submenu} submenu`);
    await ui.click(popupCommand(command), command);
    await ui.waitForNone(POPUP, "the popup menu");
}

async function menuCommandEnabled(ui: SmokeUi, menu: EditorMenuId, command: string): Promise<boolean> {
    await openMenu(ui, menu);
    await ui.waitForVisible(popupCommand(command), command);
    return await ui.attribute(popupCommand(command), DISABLED_ATTRIBUTE) === null;
}

async function waitForMenuCommandEnabled(ui: SmokeUi, menu: EditorMenuId, command: string, description: string): Promise<void> {
    await ui.waitFor(`${description} to be enabled`, async () => {
        const enabled = await menuCommandEnabled(ui, menu, command);
        await closeMenus(ui);
        return enabled;
    });
}

async function showDockTab(ui: SmokeUi, panel: DockPanelId): Promise<void> {
    await ui.click(dockTab(panel), `the ${panel} tab`);
    await ui.waitForAttribute(dockTab(panel), ARIA_SELECTED, TRUE_TEXT, `the ${panel} tab`);
    await ui.waitForVisible(dockPanel(panel), `the ${panel} panel`);
}

async function inSameStack(ui: SmokeUi, first: DockPanelId, second: DockPanelId): Promise<boolean> {
    return await ui.read<boolean>(sameStackScript(first, second));
}

async function answerTextPrompt(ui: SmokeUi, text: string): Promise<void> {
    const input = `${modal("text")} ${hookSelector(MODAL_INPUT_HOOK)}`;
    await ui.waitForVisible(modal("text"), "the name prompt");
    await ui.waitForFocus(input, "the name prompt's field");
    await ui.press(SELECT_ALL_CHORD);
    await ui.type(text);
    await ui.press(ENTER_CHORD);
    await ui.waitForNone(modal("text"), "the name prompt");
}

async function answerChainedTextPrompt(ui: SmokeUi, text: string, nextTitle: string): Promise<void> {
    const input = `${modal("text")} ${hookSelector(MODAL_INPUT_HOOK)}`;
    await ui.waitForVisible(modal("text"), "the first prompt");
    await ui.waitForFocus(input, "the first prompt's field");
    await ui.press(SELECT_ALL_CHORD);
    await ui.type(text);
    await ui.press(ENTER_CHORD);
    await ui.waitForAttribute(modal("text"), ARIA_LABEL, nextTitle, "the next prompt");
}

async function answerSchemaKeyPrompt(ui: SmokeUi, key: string): Promise<void> {
    const input = `${modal("schemaKey")} ${hookSelector(MODAL_INPUT_HOOK)}`;
    await ui.waitForVisible(modal("schemaKey"), "the schema key dialog");
    await ui.waitForFocus(input, "the schema key dialog's name field");
    await ui.type(key);
    await ui.press(ENTER_CHORD);
    await ui.waitForNone(modal("schemaKey"), "the schema key dialog");
}

function schemaAction(action: SchemaAction, keyPath: string): string {
    return `${dockPanel("assets")} ${hookSelector(SCHEMA_ACTION_HOOK, action)}${hookSelector(SCHEMA_KEY_HOOK, keyPath)}`;
}

async function fileHolds(host: SmokeHost, path: string, texts: readonly string[]): Promise<boolean> {
    try {
        const text = await host.readTextFile(path);
        return texts.every(each => text.includes(each));
    } catch {
        return false;
    }
}

async function createFromTemplate(ui: SmokeUi, template: TemplateCommand, rowsBefore: number): Promise<void> {
    await ui.click(popupCommand(template.command), template.command);
    await ui.waitForCount(ENTITY_ROWS, rowsBefore + 1, "hierarchy entity rows");
    await ui.waitFor(`the new ${template.name} to be selected in the hierarchy`, async () => (await ui.texts(SELECTED_ENTITY_ROWS)).includes(template.name));
}

async function undoCreation(ui: SmokeUi, rowsBefore: number): Promise<void> {
    await ui.press(UNDO_CHORD);
    await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after undo");
}

async function undoCreationFromMenu(ui: SmokeUi, rowsBefore: number): Promise<void> {
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after Edit > Undo");
}

const menusFlow: SmokeFlow = {
    name: "menus",
    async run({ui}) {
        for (const menu of EDITOR_MENU_IDS) {
            await openMenu(ui, menu);
            await ui.waitForAttribute(menuButton(menu), ARIA_EXPANDED, TRUE_TEXT, `the ${menu} menu button`);
            ui.expect(await ui.visibleCount(`${POPUP} ${hookSelector(COMMAND_HOOK)}`) > 0, `the ${menu} menu lists no commands`);
            await closeMenus(ui);
            await ui.waitForAttribute(menuButton(menu), ARIA_EXPANDED, FALSE_TEXT, `the ${menu} menu button`);
        }
        await openMenu(ui, "file");
        await ui.hover(menuButton("edit"), "the edit menu");
        await ui.waitForAttribute(menuButton("edit"), ARIA_EXPANDED, TRUE_TEXT, "the edit menu after hovering it with the file menu open");
        await ui.waitForAttribute(menuButton("file"), ARIA_EXPANDED, FALSE_TEXT, "the file menu after hovering away");
        await ui.waitForVisible(popupCommand(COMMANDS.undo), "Undo in the edit menu");
        await ui.click(menuButton("edit"), "the open edit menu");
        await ui.waitForNone(POPUP, "the popup menu after clicking its menu again");
        await runFromMenu(ui, "help", COMMANDS.keyboardShortcuts);
        await ui.waitForVisible(modal("shortcuts"), "the keyboard shortcuts dialog");
        await ui.press(ESCAPE_CHORD);
        await ui.waitForNone(modal("shortcuts"), "the keyboard shortcuts dialog after Escape");
    },
};

const commandPaletteFlow: SmokeFlow = {
    name: "commandPalette",
    async run({ui}) {
        await ui.press(PALETTE_CHORD);
        await ui.waitForVisible(PALETTE, "the command palette");
        await ui.waitForFocus(PALETTE_SEARCH, "the palette search");
        ui.expect(await ui.visibleCount(PALETTE_COMMANDS) >= PALETTE_MIN_COMMANDS, "the palette lists too few commands");
        await ui.type(NO_SUCH_COMMAND_TEXT);
        await ui.waitForCount(PALETTE_COMMANDS, 0, "palette commands matching nonsense");
        await ui.press(ESCAPE_CHORD);
        await ui.waitForNone(PALETTE, "the command palette after Escape");
        await ui.middleClick(dockTab("inspector"), "the Inspector tab");
        await ui.waitForNone(dockPanel("inspector"), "the inspector after middle-clicking its tab");
        await ui.press(PALETTE_CHORD);
        await ui.waitForFocus(PALETTE_SEARCH, "the palette search");
        await ui.type(INSPECTOR_QUERY);
        await ui.waitForAttribute(PALETTE_HIGHLIGHTED, COMMAND_HOOK, COMMANDS.showInspector, "the highlighted palette command");
        await ui.press(ENTER_CHORD);
        await ui.waitForNone(PALETTE, "the command palette after running a command");
        await ui.waitForVisible(dockPanel("inspector"), "the inspector reopened from the palette");
    },
};

const dockingFlow: SmokeFlow = {
    name: "docking",
    async run({ui}) {
        await ui.waitForVisible(dockPanel("inspector"), "the inspector");
        await ui.click(`${dockTab("inspector")} ${hookSelector(DOCK_TAB_CLOSE_HOOK)}`, "the Inspector tab's close button");
        await ui.waitForNone(dockTab("inspector"), "the Inspector tab after closing it");
        await ui.waitForNone(dockPanel("inspector"), "the inspector after closing its tab");
        await runFromMenu(ui, "window", COMMANDS.showInspector);
        await ui.waitForAttribute(dockTab("inspector"), ARIA_SELECTED, TRUE_TEXT, "the reopened Inspector tab");
        await ui.waitForVisible(dockPanel("inspector"), "the inspector after Window > Inspector");
        ui.expect(!await inSameStack(ui, "console", "hierarchy"), "the Console tab already shares the Hierarchy's stack");
        await ui.drag(dockTab("console"), dockTab("hierarchy"), "dragging the Console tab onto the Hierarchy tab");
        await ui.waitFor("the Console tab to join the Hierarchy's stack", () => inSameStack(ui, "console", "hierarchy"));
        await ui.waitForAttribute(dockTab("console"), ARIA_SELECTED, TRUE_TEXT, "the moved Console tab");
        await ui.waitForVisible(dockPanel("console"), "the console in the Hierarchy's stack");
        await ui.waitForNone(dockPanel("hierarchy"), "the hierarchy behind the Console tab");
        await runFromMenu(ui, "window", COMMANDS.resetLayout);
        await ui.waitFor("Reset Layout to put the Console tab back beside the Project tab", () => inSameStack(ui, "console", "project"));
        ui.expect(!await inSameStack(ui, "console", "hierarchy"), "the Console tab stayed in the Hierarchy's stack after Reset Layout");
        for (const panel of DEFAULT_SHOWN_PANELS) await ui.waitForVisible(dockPanel(panel), `the ${panel} panel after Reset Layout`);
    },
};

function sameBounds(a: DockBounds | null, b: DockBounds): boolean {
    return a !== null && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

function boundsText(bounds: DockBounds | null): string {
    return bounds === null ? "none" : `${bounds.x},${bounds.y} ${bounds.width}x${bounds.height}`;
}

async function onlyFloatingWindow(ui: SmokeUi, host: SmokeHost, description: string, replacing?: SmokeWindowPage): Promise<SmokeWindowPage> {
    const fresh = (): SmokeWindowPage[] => host.floatingWindows().filter(window => window.id !== replacing?.id);
    await ui.waitFor(`${description} to be the only floating window`, async () => host.floatingWindows().length === 1 && fresh().length === 1);
    return fresh()[0];
}

async function noFloatingWindows(ui: SmokeUi, host: SmokeHost, description: string): Promise<void> {
    await ui.waitFor(description, async () => host.floatingWindows().length === 0);
}

async function floatFromTabMenu(ui: SmokeUi, panel: DockPanelId): Promise<void> {
    await ui.rightClick(dockTab(panel), `the ${panel} tab`);
    await ui.click(popupCommand(COMMANDS.floatTab), `Float Tab in the ${panel} tab's menu`);
    await ui.waitForNone(POPUP, "the tab menu");
}

async function withPopupsBlocked(ui: SmokeUi, blocked: () => Promise<void>): Promise<void> {
    await ui.read<boolean>(BLOCK_POPUPS_SCRIPT);
    try {
        await blocked();
    } finally {
        await ui.read<boolean>(UNBLOCK_POPUPS_SCRIPT);
    }
}

async function floatingWindowFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    ui.expect(host.floatingWindows().length === 0, "a floating window was already open");
    const floatingConsole = `${FLOATING_DOCK} ${dockPanel("console")}`;
    const search = `${dockPanel("console")} ${hookSelector(CONSOLE_SEARCH_HOOK)}`;
    const entries = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK)}`;
    await showDockTab(ui, "console");
    await floatFromTabMenu(ui, "console");
    const floating = await onlyFloatingWindow(ui, host, "the Console's window");
    const floatingUi = ui.onPage(floating);
    await floatingUi.waitForVisible(floatingConsole, "the console in its floating window");
    await ui.waitForNone(dockTab("console"), "the Console tab in the main window");
    ui.expect(await ui.read<boolean>("crossOriginIsolated"), "the main window lost cross-origin isolation once a floating window opened");
    await floatingUi.click(search, "the floating console's search");
    await floatingUi.waitForFocus(search, "the floating console's search");
    await floatingUi.type(NO_MATCH_SEARCH);
    await floatingUi.waitForCount(entries, 0, "floating console entries matching nonsense");
    await floatingUi.press(SELECT_ALL_CHORD);
    await floatingUi.press(BACKSPACE_CHORD);
    await floatingUi.press(PALETTE_CHORD);
    await floatingUi.waitForVisible(PALETTE, "the command palette opened from the floating window");
    await floatingUi.press(ESCAPE_CHORD);
    await floatingUi.waitForNone(PALETTE, "the floating window's command palette after Escape");
    floating.setBounds(MOVED_FLOATING_BOUNDS);
    const moved = floating.bounds();
    let saved: DockBounds | null = null;
    await ui.waitFor(`the layout to save the moved window at ${boundsText(moved)}`, async () => sameBounds(saved = await ui.read<DockBounds | null>(SAVED_FLOATING_BOUNDS_SCRIPT), moved))
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; saved ${boundsText(saved)}`));
    await host.reloadPage();
    await waitForPageState(ui, READY_STATE, PROJECT_OPEN_TIMEOUT_MS);
    const restored = await onlyFloatingWindow(ui, host, "the Console's window reopened after a reload", floating);
    ui.expect(sameBounds(restored.bounds(), moved), `the reopened window is at ${boundsText(restored.bounds())}, not ${boundsText(moved)}`);
    note(`window ${floating.id} moved to ${boundsText(moved)}; window ${restored.id} reopened at ${boundsText(restored.bounds())} after a reload`);
    const restoredUi = ui.onPage(restored);
    await restoredUi.waitForVisible(floatingConsole, "the console in the reopened floating window");
    await restoredUi.rightClick(dockTab("console"), "the floating Console tab");
    await restoredUi.click(popupCommand(COMMANDS.dockTab), "Dock Tab in the floating Console tab's menu");
    await noFloatingWindows(ui, host, "the floating window to close once its last tab docked");
    await ui.waitFor("the docked Console tab to join the Project tab", () => inSameStack(ui, "console", "project"));
    await ui.dragOutside(dockTab("console"), "dragging the Console tab out of the main window");
    const dragged = await onlyFloatingWindow(ui, host, "the window the dragged Console tab opened");
    await ui.onPage(dragged).waitForVisible(floatingConsole, "the dragged console in its floating window");
    dragged.close();
    await noFloatingWindows(ui, host, "the floating window to close from its frame");
    await ui.waitForNone(dockTab("console"), "the Console tab once its window closed");
    await runFromMenu(ui, "window", COMMANDS.showConsole);
    await ui.waitFor("Window > Console to reopen the Console beside the Project tab", () => inSameStack(ui, "console", "project"));
    await floatFromTabMenu(ui, "console");
    await onlyFloatingWindow(ui, host, "the Console's window, floated again");
    await runFromMenu(ui, "window", COMMANDS.resetLayout);
    await noFloatingWindows(ui, host, "Reset Layout to close the floating window");
    await ui.waitFor("Reset Layout to put the Console tab back beside the Project tab", () => inSameStack(ui, "console", "project"));
    await withPopupsBlocked(ui, async () => {
        await floatFromTabMenu(ui, "console");
        await ui.waitFor("a warning that the blocked window sent the Console back", async () => (await ui.texts(CONSOLE_WARNINGS)).some(text => text.includes(POPUP_BLOCKED_TEXT)));
    });
    ui.expect(host.floatingWindows().length === 0, "a floating window opened while pop-ups were blocked");
    await ui.waitFor("the blocked Console to stay beside the Project tab", () => inSameStack(ui, "console", "project"));
}

const floatingWindowFlow: SmokeFlow = {
    name: "floatingWindow",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await floatingWindowFlowSteps(ui, host, note);
        } finally {
            if (host.floatingWindows().length > 0) await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        }
    },
};

function viewportText(viewport: SmokeViewport | undefined): string {
    if (viewport === undefined) return "no such view";
    return `${viewport.drawnPixels} drawn pixels in ${viewport.floating ? "a floating" : "the main"} window`;
}

function fillsView(fit: ViewportFit | null): fit is ViewportFit {
    return fit !== null && fit.viewportWidth > 0 && fit.viewportHeight > 0
        && fit.canvasWidth >= fit.viewportWidth * MIN_CANVAS_FILL && fit.canvasHeight >= fit.viewportHeight * MIN_CANVAS_FILL
        && fit.canvasWidth <= fit.viewportWidth + CANVAS_FIT_TOLERANCE_PX && fit.canvasHeight <= fit.viewportHeight + CANVAS_FIT_TOLERANCE_PX;
}

async function waitForRenderedCanvasFit(page: SmokeUi, host: SmokeHost, id: string, description: string): Promise<void> {
    let fit: ViewportFit | null = null;
    await page.waitFor(description, async () => {
        await host.viewports();
        fit = await page.read<ViewportFit | null>(viewportFitScript(id));
        return fillsView(fit);
    }).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${fitText(fit)}`));
}

async function waitForCanvasFill(page: SmokeUi, id: string, description: string, grewFrom?: ViewportFit | null): Promise<ViewportFit> {
    let fit: ViewportFit | null = null;
    const grown = (seen: ViewportFit): boolean => grewFrom === undefined || grewFrom === null || seen.viewportWidth > grewFrom.viewportWidth;
    await page.waitFor(description, async () => {
        fit = await page.read<ViewportFit | null>(viewportFitScript(id));
        return fillsView(fit) && grown(fit);
    }).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${fitText(fit)}${grewFrom === undefined ? "" : `, before ${fitText(grewFrom)}`}`));
    return fit!;
}

async function waitForViewportDrawing(page: SmokeUi, host: SmokeHost, id: string, floating: boolean, description: string, timeoutMs: number = VIEWPORT_DRAW_TIMEOUT_MS): Promise<SmokeViewport> {
    await waitForCanvasFill(page, id, `the ${id} canvas to fill its view before checking that ${description}`);
    let seen: SmokeViewport | undefined;
    await page.waitFor(description, async () => {
        seen = (await host.viewports()).find(viewport => viewport.id === id);
        return seen !== undefined && seen.floating === floating && seen.drawnPixels >= MIN_VIEWPORT_DRAWN_PIXELS;
    }, timeoutMs).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${viewportText(seen)}`));
    return seen!;
}

async function viewDraws(page: SmokeUi, host: SmokeHost, id: string, floating: boolean): Promise<boolean> {
    const place = floating ? "its floating window" : "the main window";
    return await waitForViewportDrawing(page, host, id, floating, `the ${id} view draws in ${place}`, BASELINE_DRAW_TIMEOUT_MS).then(() => true, () => false);
}

async function drawsInMainWindow(ui: SmokeUi, host: SmokeHost, id: string): Promise<boolean> {
    return await viewDraws(ui, host, id, false);
}

function drawnText(viewport: SmokeViewport | undefined): string {
    return viewport === undefined ? "not checked" : `${viewport.drawnPixels} drawn pixels`;
}

function fitText(fit: ViewportFit | null): string {
    if (fit === null) return "no shown canvas";
    return `a ${Math.round(fit.canvasWidth)}x${Math.round(fit.canvasHeight)} canvas in a ${Math.round(fit.viewportWidth)}x${Math.round(fit.viewportHeight)} view`;
}

async function resizeFloatingGameView(floatingUi: SmokeUi, floating: SmokeWindowPage): Promise<ViewportFit> {
    const before = await floatingUi.read<ViewportFit | null>(viewportFitScript(GAME_VIEW_ID));
    floating.setBounds(LANDSCAPE_FLOATING_BOUNDS);
    return await waitForCanvasFill(floatingUi, GAME_VIEW_ID, "the Game canvas to refit its floating window once the window grew", before);
}

async function setPlaying(ui: SmokeUi, playing: boolean): Promise<void> {
    const play = toolbarCommand(COMMANDS.play);
    const wanted = playing ? TRUE_TEXT : FALSE_TEXT;
    if (await ui.attribute(play, ARIA_PRESSED) === wanted) return;
    await ui.click(play, playing ? "the Play button" : "the Stop button");
    await ui.waitForAttribute(play, ARIA_PRESSED, wanted, "the Play button");
}

function clipPane(path: string): string {
    return `${dockPanel("inspector")} ${hookSelector(AUDIO_CLIP_PANE_HOOK, path)}`;
}

function clipPreviewButton(path: string): string {
    return `${clipPane(path)} ${hookSelector(AUDIO_PREVIEW_HOOK)}`;
}

function clipPreloadCheckbox(path: string): string {
    return `${clipPane(path)} ${hookSelector(AUDIO_PRELOAD_HOOK, path)}`;
}

function installPreviewProbeScript(button: string): string {
    return `(() => {
        const button = document.querySelector(${JSON.stringify(button)});
        if (button === null) return false;
        const states = window.${PREVIEW_PROBE_PROPERTY} = [button.getAttribute(${JSON.stringify(AUDIO_PREVIEW_HOOK)})];
        new MutationObserver(() => states.push(button.getAttribute(${JSON.stringify(AUDIO_PREVIEW_HOOK)}))).observe(button, {attributes: true, attributeFilter: [${JSON.stringify(AUDIO_PREVIEW_HOOK)}]});
        return true;
    })()`;
}

function checkedScript(selector: string): string {
    return `(document.querySelector(${JSON.stringify(selector)})?.checked ?? null)`;
}

async function audioCounts(ui: SmokeUi): Promise<AudioCounts> {
    const text = await ui.attribute(GAME_VIEWPORT, AUDIO_COUNTS_HOOK);
    if (text === null) return ui.fail(`the Game view shows no ${AUDIO_COUNTS_HOOK}: the page has seen no audio records from the game`);
    return JSON.parse(text) as AudioCounts;
}

async function waitForAudioCounts(ui: SmokeUi, description: string, wanted: (counts: AudioCounts) => boolean): Promise<AudioCounts> {
    let seen: AudioCounts | undefined;
    await ui.waitFor(description, async () => wanted(seen = await audioCounts(ui))).catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; saw ${JSON.stringify(seen ?? null)}`));
    return seen!;
}

async function pressInGameView(ui: SmokeUi, chord: string): Promise<void> {
    await ui.click(GAME_VIEWPORT, "the Game view");
    await ui.waitForFocus(GAME_CANVAS, "the Game view's canvas");
    await ui.press(chord);
}

async function selectClip(ui: SmokeUi, path: string): Promise<void> {
    await ui.click(projectItem(path), path);
    await ui.waitForAttribute(projectItem(path), ARIA_SELECTED, TRUE_TEXT, path);
    await ui.waitForVisible(clipPane(path), `the clip pane of ${path} in the Inspector`);
}

async function previewToggles(ui: SmokeUi, path: string): Promise<string> {
    const button = clipPreviewButton(path);
    await ui.waitForAttribute(button, AUDIO_PREVIEW_HOOK, IDLE_PREVIEW, `the preview button of ${path}`);
    ui.expect(await ui.read<boolean>(installPreviewProbeScript(button)), `the preview button of ${path} could not be watched`);
    await ui.click(button, `the preview button of ${path}`);
    let states: readonly string[] = [];
    await ui.waitFor(`the preview of ${path} to play`, async () => {
        states = await ui.read<string[]>(PREVIEW_PROBE_SCRIPT);
        return states.includes(PLAYING_PREVIEW) || states.includes(FAILED_PREVIEW);
    }).catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; the button went ${states.join(" -> ")}`));
    ui.expect(!states.includes(FAILED_PREVIEW), `the preview of ${path} failed: ${await ui.attribute(button, TITLE_ATTRIBUTE) ?? ""}`);
    if (await ui.attribute(button, AUDIO_PREVIEW_HOOK) !== IDLE_PREVIEW) await ui.click(button, `the preview button of ${path} to stop it`);
    await ui.waitForAttribute(button, AUDIO_PREVIEW_HOOK, IDLE_PREVIEW, `the preview button of ${path} after stopping`);
    return (await ui.read<string[]>(PREVIEW_PROBE_SCRIPT)).join(" -> ");
}

async function preloadShown(ui: SmokeUi, path: string): Promise<boolean | null> {
    const checkbox = clipPreloadCheckbox(path);
    if (await ui.attribute(checkbox, DISABLED_ATTRIBUTE) !== null) return null;
    return await ui.read<boolean | null>(checkedScript(checkbox));
}

async function waitForPreload(ui: SmokeUi, path: string, preload: boolean, description: string): Promise<void> {
    let seen: boolean | null = null;
    await ui.waitFor(description, async () => (seen = await preloadShown(ui, path)) === preload)
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; the checkbox showed ${String(seen)}`));
}

async function playbackSteps(ui: SmokeUi): Promise<string> {
    await setPlaying(ui, false);
    const editing = await audioCounts(ui);
    await pressInGameView(ui, BEEP_CHORD);
    await ui.read<boolean>(pauseScript(EDIT_MODE_SILENCE_MS));
    ui.expect((await audioCounts(ui)).plays === editing.plays, `${BEEP_CHORD} in the Game view played audio in edit mode`);
    await setPlaying(ui, true);
    await pressInGameView(ui, BEEP_CHORD);
    const beeped = await waitForAudioCounts(ui, `a PLAY after ${BEEP_CHORD} in play mode`, counts => counts.plays > editing.plays);
    await ui.press(HUM_CHORD);
    const humming = await waitForAudioCounts(ui, `a PLAY of the hum after ${HUM_CHORD}`, counts => counts.plays > beeped.plays && counts.liveVoices > NO_LIVE_VOICES);
    const pause = toolbarCommand(COMMANDS.pause);
    await ui.click(pause, "the Pause button");
    await ui.waitForAttribute(pause, ARIA_PRESSED, TRUE_TEXT, "the Pause button");
    const paused = await waitForAudioCounts(ui, "a SUSPEND after Pause", counts => counts.suspends > humming.suspends);
    ui.expect(paused.stopAlls === humming.stopAlls && paused.liveVoices > NO_LIVE_VOICES, `Pause stopped voices: ${JSON.stringify(paused)}`);
    await setPlaying(ui, false);
    const stopped = await waitForAudioCounts(ui, "no live voices after Stop", counts => counts.liveVoices === NO_LIVE_VOICES);
    return `editing ${JSON.stringify(editing)}, playing ${JSON.stringify(humming)}, paused ${JSON.stringify(paused)}, stopped ${JSON.stringify(stopped)}`;
}

async function clipSteps(ui: SmokeUi): Promise<string> {
    await showDockTab(ui, "project");
    if (!await ui.isVisible(projectItem(BEEP_CLIP))) {
        await ui.click(projectItem(SOUNDS_FOLDER), `the ${SOUNDS_FOLDER} folder`);
        await ui.press(ENTER_CHORD);
        await ui.waitForVisible(projectItem(BEEP_CLIP), `${BEEP_CLIP} in the Project panel`);
    }
    await selectClip(ui, BEEP_CLIP);
    const previewed = await previewToggles(ui, BEEP_CLIP);
    await selectClip(ui, HUM_CLIP);
    await ui.waitFor(`the Preload checkbox of ${HUM_CLIP} to show its setting`, async () => await preloadShown(ui, HUM_CLIP) !== null);
    const preloadBefore = await preloadShown(ui, HUM_CLIP) === true;
    try {
        await ui.click(clipPreloadCheckbox(HUM_CLIP), `the Preload checkbox of ${HUM_CLIP}`);
        await waitForPreload(ui, HUM_CLIP, !preloadBefore, `the Preload checkbox of ${HUM_CLIP} to change`);
        await runFromMenu(ui, "edit", COMMANDS.undo);
        await waitForPreload(ui, HUM_CLIP, preloadBefore, `undo to restore the Preload setting of ${HUM_CLIP}`);
    } finally {
        if (await preloadShown(ui, HUM_CLIP) === !preloadBefore) await ui.click(clipPreloadCheckbox(HUM_CLIP), `the Preload checkbox of ${HUM_CLIP} to restore it`);
    }
    return `the ${BEEP_CLIP} preview went ${previewed}; Preload of ${HUM_CLIP} toggled from ${String(preloadBefore)} and undone`;
}

async function checkFloatingGameInput(ui: SmokeUi, floatingUi: SmokeUi): Promise<void> {
    await floatingUi.read<boolean>(INSTALL_INPUT_PROBE_SCRIPT);
    await floatingUi.click(FLOATING_GAME_VIEWPORT, "the floating Game view");
    await floatingUi.waitForFocus(FLOATING_GAME_CANVAS, "the floating Game view's canvas");
    await floatingUi.press(GAME_KEY_CHORD);
    await floatingUi.press(PALETTE_CHORD);
    let probe: GameInputProbe | undefined;
    await floatingUi.waitFor("the floating Game view's input listeners to take a click, a key and a command chord", async () => {
        probe = await floatingUi.read<GameInputProbe>(INPUT_PROBE_SCRIPT);
        return probe.keyboard && probe.pointer && probe.commandChords > 0;
    }).catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; saw ${JSON.stringify(probe ?? null)}`));
    ui.expect(!await floatingUi.isVisible(PALETTE) && !await ui.isVisible(PALETTE), "the command palette opened while the floating game canvas had focus");
}

async function pickedFramedEntity(ui: SmokeUi, host: SmokeHost, scene: ScenePickView, template: TemplateCommand): Promise<boolean> {
    if (!await menuCommandEnabled(ui, "edit", COMMANDS.frameSelected)) {
        await closeMenus(ui);
        return false;
    }
    await ui.click(popupCommand(COMMANDS.frameSelected), "Frame Selected");
    await ui.waitForNone(POPUP, "the edit menu");
    await ui.read<boolean>(SETTLE_SCRIPT);
    await waitForRenderedCanvasFit(scene.page, host, scene.view, `the ${scene.view} canvas to fit its view before picking in it`);
    await scene.page.click(scene.overlay, "the centre of the Scene view", TOGGLE_MODIFIERS);
    const changed = async (): Promise<boolean> => await ui.visibleCount(SELECTED_ENTITY_ROWS) !== 1;
    return await ui.waitFor(`a Ctrl+click on the framed ${template.name} to change the selection`, changed, PICK_TIMEOUT_MS).then(() => true, () => false);
}

async function pickableTemplates(scene: ScenePickView): Promise<readonly TemplateCommand[]> {
    const seen: {camera: string | null} = {camera: null};
    await scene.page.waitFor("the Scene view to report its camera before picking", async () => (seen.camera = await scene.page.attribute(scene.overlay, SCENE_CAMERA_HOOK)) !== null);
    return seen.camera?.startsWith(ORTHOGRAPHIC_CAMERA_PREFIX) === true ? ORTHOGRAPHIC_PICKABLE_TEMPLATES : PICKABLE_TEMPLATES;
}

async function createPickedEntity(ui: SmokeUi, host: SmokeHost, scene: ScenePickView): Promise<CreatedEntity> {
    const rotate = toolbarCommand(COMMANDS.rotateTool);
    await ui.click(rotate, "the Rotate tool");
    await ui.waitForAttribute(rotate, ARIA_PRESSED, TRUE_TEXT, "the Rotate tool");
    const tried: string[] = [];
    try {
        for (const template of await pickableTemplates(scene)) {
            const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
            if (!await menuCommandEnabled(ui, "entity", template.command)) {
                await closeMenus(ui);
                continue;
            }
            await createFromTemplate(ui, template, rowsBefore);
            if (await pickedFramedEntity(ui, host, scene, template)) return {template, rowsBefore};
            tried.push(template.name);            await undoCreationFromMenu(ui, rowsBefore);
        }
        return ui.fail(tried.length === 0 ? "this game offers no entity template to pick in the Scene view" : `a Ctrl+click in the Scene view picked no framed ${tried.join(" or ")}`);
    } finally {
        await ui.click(toolbarCommand(COMMANDS.moveTool), "the Move tool").catch(() => undefined);
    }
}

async function waitForSceneFrames(page: SmokeUi, after: number, description: string): Promise<number> {
    const seen: {frames: number | null} = {frames: null};
    await page.waitFor(description, async () => {
        seen.frames = await page.read<number | null>(FLOATING_SCENE_FRAMES_SCRIPT);
        return seen.frames !== null && seen.frames > after;
    }).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${String(seen.frames)} presented frames, wanted more than ${after}`));
    return seen.frames ?? after;
}

async function waitForScenePresenting(floatingUi: SmokeUi, description: string): Promise<number> {
    const first = await waitForSceneFrames(floatingUi, NO_FRAMES, `${description} to report presented frames`);
    return await waitForSceneFrames(floatingUi, first + RESUMED_FRAMES, `${description} to keep presenting frames`);
}

async function waitForVisibility(page: SmokeUi, state: DocumentVisibilityState, description: string): Promise<void> {
    await page.waitFor(description, async () => await page.read<string>(VISIBILITY_STATE_SCRIPT) === state);
}

async function pageClockMs(ui: SmokeUi): Promise<number> {
    return await ui.read<number>(PAGE_CLOCK_SCRIPT);
}

async function showOffscreen(page: SmokeUi, floating: SmokeWindowPage, description: string): Promise<void> {
    floating.setBounds(OFFSCREEN_FLOATING_BOUNDS);
    floating.showInactive();
    await waitForVisibility(page, VISIBLE_DOCUMENT, `${description} shown off-screen to have a visible document`);
}

async function checkMinimizedSceneView(ui: SmokeUi, floatingUi: SmokeUi, floating: SmokeWindowPage): Promise<string> {
    await showOffscreen(floatingUi, floating, "the floating window");
    const first = await waitForSceneFrames(floatingUi, NO_FRAMES, "the floating Scene view to report presented frames");
    const firstAt = await pageClockMs(ui);
    await ui.read<boolean>(pauseScript(FRAME_RATE_SAMPLE_MS));
    const sampled = await waitForSceneFrames(floatingUi, first, "the floating Scene view to present more frames");
    const framesPerMs = (sampled - first) / Math.max(1, await pageClockMs(ui) - firstAt);
    floating.minimize();
    await waitForVisibility(floatingUi, HIDDEN_DOCUMENT, "the minimized floating window's document to be hidden");
    const hiddenAt = await pageClockMs(ui);
    await ui.read<boolean>(pauseScript(MINIMIZED_HOLD_MS));
    const held = await floatingUi.read<number | null>(FLOATING_SCENE_FRAMES_SCRIPT) ?? sampled;
    floating.showInactive();
    await waitForVisibility(floatingUi, VISIBLE_DOCUMENT, "the restored floating window's document to be visible");
    const resumed = await waitForSceneFrames(floatingUi, held, "the restored Scene view to report frames again");
    const hiddenMs = await pageClockMs(ui) - hiddenAt;
    const expected = framesPerMs * hiddenMs;
    const whileHidden = resumed - held;
    const judged = expected >= MIN_FRAMES_TO_JUDGE;
    if (judged) {
        ui.expect(whileHidden <= expected * MAX_FRAME_SHARE_WHILE_MINIMIZED,
            `the Scene view presented ${whileHidden} frames across ${Math.round(hiddenMs)} ms minimized, close to the ${Math.round(expected)} it presents shown`);
    }
    const again = await waitForSceneFrames(floatingUi, resumed + RESUMED_FRAMES, "the restored Scene view to keep presenting frames");
    const judgement = judged ? "" : ", too few to judge";
    return `minimized for ${Math.round(hiddenMs)} ms the floating Scene view presented ${whileHidden} frames (about ${Math.round(expected)} at its shown rate${judgement}); restored, it presented ${again - resumed} more`;
}

async function floatingViewportsFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    ui.expect(host.floatingWindows().length === 0, "a floating window was already open");
    const sceneDraws = await drawsInMainWindow(ui, host, SCENE_VIEW_ID);
    const gameDraws = await drawsInMainWindow(ui, host, GAME_VIEW_ID);
    if (!sceneDraws) note("the Scene view draws nothing of the open scene (Scene views draw no UI), so where the Scene view draws was not checked");
    if (!gameDraws) note("the Game view draws nothing outside play, so where it draws was checked only while playing");
    await floatFromTabMenu(ui, "game");
    const floating = await onlyFloatingWindow(ui, host, "the Game view's window");
    const floatingUi = ui.onPage(floating);
    await floatingUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel("game")}`, "the Game view in its floating window");
    await ui.waitForNone(dockTab("game"), "the Game tab in the main window");
    const floated = gameDraws ? await waitForViewportDrawing(floatingUi, host, GAME_VIEW_ID, true, "the Game view to draw in its floating window") : undefined;
    const resized = await resizeFloatingGameView(floatingUi, floating);
    note(`the floating window grew to ${boundsText(floating.bounds())} and its Game view refitted to ${fitText(resized)}`);
    await setPlaying(ui, true);
    const playing = await waitForViewportDrawing(floatingUi, host, GAME_VIEW_ID, true, "the Game view to draw in its floating window while playing");
    await checkFloatingGameInput(ui, floatingUi);
    await setPlaying(ui, false);
    await ui.click(`${dockTab("scene")} ${hookSelector(DOCK_TAB_CLOSE_HOOK)}`, "the Scene tab's close button");
    await ui.waitForNone(dockTab("scene"), "the Scene tab after closing it");
    await floatingUi.rightClick(dockTab("game"), "the floating Game tab");
    await floatingUi.click(popupSubmenu(ADD_TAB_SUBMENU), "the Add Tab submenu");
    await floatingUi.click(popupCommand(COMMANDS.addTab), "Scene in the Add Tab submenu");
    await floatingUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel("scene")}`, "the Scene view added to the floating window");
    await floatingUi.drag(dockTab("scene"), `${FLOATING_DOCK} ${DOCK_STACK}`, "dragging the Scene tab to the right edge of its stack", SPLIT_DROP_POINT);
    await floatingUi.waitFor("the Scene and Game views to split the floating window", async () => !await inSameStack(floatingUi, "scene", "game"));
    await floatingUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel("game")}`, "the Game view beside the Scene view");
    await showOffscreen(floatingUi, floating, "the floating Scene and Game window");
    const created = await createPickedEntity(ui, host, {page: floatingUi, overlay: FLOATING_SCENE_OVERLAY, view: SCENE_VIEW_ID});
    const scene = sceneDraws ? await waitForViewportDrawing(floatingUi, host, SCENE_VIEW_ID, true, "the Scene view to draw in the floating window") : undefined;
    const game = gameDraws ? await waitForViewportDrawing(floatingUi, host, GAME_VIEW_ID, true, "the Game view to draw beside the Scene view") : undefined;
    note(`floating window ${floating.id}: Game ${drawnText(floated)} alone and ${playing.drawnPixels} drawn pixels while playing, then Scene ${drawnText(scene)} and Game ${drawnText(game)} split; a Ctrl+click there picked the framed ${created.template.name}`);
    note(await checkMinimizedSceneView(ui, floatingUi, floating));
    await floatingUi.rightClick(dockTab("scene"), "the floating Scene tab");
    await floatingUi.click(popupCommand(COMMANDS.dockTab), "Dock Tab in the floating Scene tab's menu");
    await ui.waitForVisible(`${MAIN_DOCK} ${dockPanel("scene")}`, "the Scene view docked in the main window");
    await floatingUi.rightClick(dockTab("game"), "the floating Game tab");
    await floatingUi.click(popupCommand(COMMANDS.dockTab), "Dock Tab in the floating Game tab's menu");
    await noFloatingWindows(ui, host, "the floating window to close once both views docked");
    const dockedScene = sceneDraws ? await waitForViewportDrawing(ui, host, SCENE_VIEW_ID, false, "the docked Scene view to draw in the main window") : undefined;
    const dockedGame = gameDraws ? await waitForViewportDrawing(ui, host, GAME_VIEW_ID, false, "the docked Game view to draw in the main window") : undefined;
    note(`docked back: Scene ${drawnText(dockedScene)} and Game ${drawnText(dockedGame)} in the main window`);
    await undoCreationFromMenu(ui, created.rowsBefore);
    await floatFromTabMenu(ui, "game");
    const beforeReload = await onlyFloatingWindow(ui, host, "the Game view's window, floated again");
    await host.reloadPage();
    await waitForPageState(ui, READY_STATE, PROJECT_OPEN_TIMEOUT_MS);
    const restored = await onlyFloatingWindow(ui, host, "the Game view's window reopened after a reload", beforeReload);
    const restoredUi = ui.onPage(restored);
    await restoredUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel("game")}`, "the Game view in the reopened floating window");
    await setPlaying(ui, true);
    const restoredGame = await waitForViewportDrawing(restoredUi, host, GAME_VIEW_ID, true, "the restored floating Game view to draw while playing after a reload");
    await setPlaying(ui, false);
    note(`after a reload window ${restored.id} shows the Game view with ${restoredGame.drawnPixels} drawn pixels while playing`);
}

const floatingViewportsFlow: SmokeFlow = {
    name: "floatingViewports",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await floatingViewportsFlowSteps(ui, host, note);
        } finally {
            await setPlaying(ui, false).catch(() => undefined);
            await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        }
    },
};

function sceneOverlay(view: SceneViewId): string {
    return hookSelector(SCENE_OVERLAY_HOOK, view);
}

function sceneAttributeScript(view: SceneViewId, attribute: string): string {
    return `document.querySelector(${JSON.stringify(sceneOverlay(view))})?.getAttribute(${JSON.stringify(attribute)}) ?? null`;
}

function stackOfTabScript(panel: DockPanelId): string {
    return `document.querySelector(${JSON.stringify(dockTab(panel))})?.closest(${JSON.stringify(DOCK_STACK)})?.getAttribute(${JSON.stringify(DOCK_STACK_HOOK)}) ?? null`;
}

async function sceneCamera(page: SmokeUi, view: SceneViewId, description: string): Promise<string> {
    const seen: {camera: string | null} = {camera: null};
    await page.waitFor(`${description} to report its camera`, async () => (seen.camera = await page.read<string | null>(sceneAttributeScript(view, SCENE_CAMERA_HOOK))) !== null);
    return seen.camera ?? "";
}

async function waitForSceneCamera(page: SmokeUi, view: SceneViewId, wanted: string, description: string): Promise<void> {
    let camera: string | null = null;
    await page.waitFor(description, async () => (camera = await page.read<string | null>(sceneAttributeScript(view, SCENE_CAMERA_HOOK))) === wanted)
        .catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${String(camera)}, wanted ${wanted}`));
}

async function capturedView(host: SmokeHost, view: string): Promise<SmokeViewport | undefined> {
    return (await host.viewports()).find(viewport => viewport.id === view);
}

async function redrawnView(ui: SmokeUi, host: SmokeHost, before: SmokeViewport): Promise<SmokeViewport> {
    const seen: {view: SmokeViewport | undefined} = {view: undefined};
    await ui.waitFor(`the ${before.id} view to draw a different image`, async () => {
        seen.view = await capturedView(host, before.id);
        return seen.view !== undefined && seen.view.drawnPixels > 0 && seen.view.pixelHash !== before.pixelHash;
    });
    return seen.view ?? before;
}

async function addSecondSceneView(ui: SmokeUi): Promise<void> {
    await ui.rightClick(dockTab(FIRST_SCENE_VIEW), "the Scene tab");
    await ui.click(popupSubmenu(ADD_TAB_SUBMENU), "the Add Tab submenu");
    await ui.click(popupCommand(COMMANDS.addTab), "Scene in the Add Tab submenu");
    await ui.waitForNone(POPUP, "the tab menu");
    await ui.waitForAttribute(dockTab(SECOND_SCENE_VIEW), ARIA_SELECTED, TRUE_TEXT, "the second Scene view's tab");
    const stack = await ui.read<string | null>(stackOfTabScript(SECOND_SCENE_VIEW));
    ui.expect(stack !== null, "the second Scene view's tab is in no stack");
    await ui.drag(dockTab(SECOND_SCENE_VIEW), hookSelector(DOCK_STACK_HOOK, stack!), "dragging the second Scene view's tab to the right edge of its stack", SPLIT_DROP_POINT);
    await ui.waitFor("the two Scene views to split their stack", async () => !await inSameStack(ui, FIRST_SCENE_VIEW, SECOND_SCENE_VIEW));
    await ui.waitForVisible(dockPanel(FIRST_SCENE_VIEW), "the first Scene view beside the second");
    await ui.waitForVisible(dockPanel(SECOND_SCENE_VIEW), "the second Scene view beside the first");
}

async function panSceneView(ui: SmokeUi, view: SceneViewId): Promise<void> {
    const hand = toolbarCommand(COMMANDS.handTool);
    await ui.click(hand, "the Hand tool");
    await ui.waitForAttribute(hand, ARIA_PRESSED, TRUE_TEXT, "the Hand tool");
    try {
        await ui.drag(sceneOverlay(view), sceneOverlay(view), `panning the ${view} Scene view`, PAN_DRAG_END);
    } finally {
        await ui.click(toolbarCommand(COMMANDS.moveTool), "the Move tool");
    }
}

async function multipleSceneViewsFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    await noFloatingWindows(ui, host, "every floating window to have closed before a second Scene view opens");
    const sceneDraws = await drawsInMainWindow(ui, host, FIRST_SCENE_VIEW);
    await addSecondSceneView(ui);
    const firstCamera = await sceneCamera(ui, FIRST_SCENE_VIEW, "the first Scene view");
    const secondStart = await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view");
    const before = sceneDraws ? await waitForViewportDrawing(ui, host, SECOND_SCENE_VIEW, false, "the second Scene view to draw beside the first") : undefined;
    await panSceneView(ui, SECOND_SCENE_VIEW);
    await ui.waitFor("the panned second Scene view to report a camera of its own", async () => await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view") !== secondStart);
    await waitForSceneCamera(ui, FIRST_SCENE_VIEW, firstCamera, "the first Scene view to keep its camera while the second pans");
    if (before !== undefined) {
        const panned = await redrawnView(ui, host, before);
        const first = await capturedView(host, FIRST_SCENE_VIEW);
        ui.expect(first !== undefined && first.drawnPixels > 0 && first.pixelHash !== panned.pixelHash, "the two Scene views drew the same image");
        note(`Scene ${first?.drawnPixels ?? 0} and Scene (2) ${panned.drawnPixels} drawn pixels after panning Scene (2), and their images differ`);
    } else {
        note("the Scene view draws nothing of the open scene (Scene views draw no UI), so the two views' images were not compared");
    }
    const created = await createPickedEntity(ui, host, {page: ui, overlay: sceneOverlay(SECOND_SCENE_VIEW), view: SECOND_SCENE_VIEW});
    await waitForSceneCamera(ui, FIRST_SCENE_VIEW, firstCamera, "Frame Selected in the second Scene view to leave the first view's camera alone");
    note(`a Ctrl+click in Scene (2) picked the ${created.template.name} it framed, and the first view kept its camera`);
    await undoCreationFromMenu(ui, created.rowsBefore);
    const framed = await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view");
    await panSceneView(ui, SECOND_SCENE_VIEW);
    await ui.waitFor("the second Scene view to pan away from where it framed", async () => await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view") !== framed);
    const secondCamera = await sceneCamera(ui, SECOND_SCENE_VIEW, "the second Scene view");
    ui.expect(secondCamera !== firstCamera, `the two Scene views share the camera ${secondCamera}`);
    await floatFromTabMenu(ui, SECOND_SCENE_VIEW);
    const floating = await onlyFloatingWindow(ui, host, "the second Scene view's window");
    const floatingUi = ui.onPage(floating);
    await floatingUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel(SECOND_SCENE_VIEW)}`, "the second Scene view in its floating window");
    await waitForCanvasFill(ui, GAME_VIEW_ID, "the Game canvas to refit the space the second Scene view left");
    await waitForScenePresenting(floatingUi, "the floated second Scene view");
    const floatingDraws = sceneDraws && await viewDraws(floatingUi, host, SECOND_SCENE_VIEW, true);
    await waitForSceneCamera(floatingUi, SECOND_SCENE_VIEW, secondCamera, "the floated second Scene view to keep its camera");
    await ui.read<boolean>(pauseScript(CAMERA_STORE_SETTLE_MS));
    await host.reloadPage();
    await waitForPageState(ui, READY_STATE, PROJECT_OPEN_TIMEOUT_MS);
    const restored = await onlyFloatingWindow(ui, host, "the second Scene view's window reopened after a reload", floating);
    const restoredUi = ui.onPage(restored);
    await restoredUi.waitForVisible(`${FLOATING_DOCK} ${dockPanel(SECOND_SCENE_VIEW)}`, "the second Scene view in the reopened floating window");
    await waitForSceneCamera(restoredUi, SECOND_SCENE_VIEW, secondCamera, "the second Scene view to come back with its camera after a reload");
    await waitForSceneCamera(ui, FIRST_SCENE_VIEW, firstCamera, "the first Scene view to come back with its camera after a reload");
    const restoredFrames = await waitForScenePresenting(restoredUi, "the restored second Scene view");
    if (floatingDraws) await waitForViewportDrawing(restoredUi, host, SECOND_SCENE_VIEW, true, "the restored second Scene view to draw");
    const restoredDrawing = floatingDraws ? "" : ` (it presented ${restoredFrames} frames; its camera sees nothing of the open scene in that window, so its pixels were not checked)`;
    note(`after a reload window ${restored.id} shows Scene (2) at ${secondCamera} and the main window's Scene at ${firstCamera}${restoredDrawing}`);
    await restoredUi.click(`${dockTab(SECOND_SCENE_VIEW)} ${hookSelector(DOCK_TAB_CLOSE_HOOK)}`, "the second Scene view's close button");
    await noFloatingWindows(ui, host, "the floating window to close with its only Scene view");
    await ui.waitForNone(dockTab(SECOND_SCENE_VIEW), "the second Scene view's tab after closing it");
    let views: string | null = null;
    await ui.waitFor("the world to report one Scene view once the second closed", async () => (views = await ui.read<string | null>(sceneAttributeScript(FIRST_SCENE_VIEW, SCENE_VIEWS_HOOK))) === FIRST_SCENE_VIEW)
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; it reports ${String(views)}`));
}

const multipleSceneViewsFlow: SmokeFlow = {
    name: "multipleSceneViews",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await multipleSceneViewsFlowSteps(ui, host, note);
        } finally {
            await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        }
    },
};

const OVERLAY_TEMPLATES: readonly TemplateCommand[] = [SPRITE_TEMPLATE, ROTATED_TEMPLATE];
const FRAME_INFO_SOURCE: SceneInfoSource = "frame";
const ONE_SELECTED_BOUNDS = "1";
const PLAYING_OVERLAY_FRAMES = 10;
const FLOATING_SCENE_OVERLAY_SCRIPT = `(() => {
    const overlay = document.querySelector(${JSON.stringify(FLOATING_SCENE_OVERLAY)});
    if (overlay === null) return null;
    const frames = overlay.getAttribute(${JSON.stringify(SCENE_FRAMES_HOOK)});
    return {source: overlay.getAttribute(${JSON.stringify(SCENE_INFO_SOURCE_HOOK)}), bounds: overlay.getAttribute(${JSON.stringify(SCENE_BOUNDS_HOOK)}), frames: frames === null ? null : Number(frames)};
})()`;

interface SceneOverlayReport {
    readonly source: string | null;
    readonly bounds: string | null;
    readonly frames: number | null;
}

function overlayReportText(report: SceneOverlayReport | null): string {
    return report === null ? "no Scene overlay" : `info from a ${String(report.source)} with ${String(report.bounds)} bounds, frame ${String(report.frames)}`;
}

async function waitForFrameCarriedSelection(page: SmokeUi, after: number, description: string): Promise<SceneOverlayReport> {
    const seen: {report: SceneOverlayReport | null} = {report: null};
    await page.waitFor(description, async () => {
        const report = seen.report = await page.read<SceneOverlayReport | null>(FLOATING_SCENE_OVERLAY_SCRIPT);
        return report !== null && report.source === FRAME_INFO_SOURCE && report.bounds === ONE_SELECTED_BOUNDS && report.frames !== null && report.frames > after;
    }).catch(error => page.fail(`${error instanceof Error ? error.message : String(error)}; saw ${overlayReportText(seen.report)}`));
    return seen.report!;
}

async function createSelectedEntity(ui: SmokeUi): Promise<CreatedEntity> {
    for (const template of OVERLAY_TEMPLATES) {
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        if (!await menuCommandEnabled(ui, "entity", template.command)) {
            await closeMenus(ui);
            continue;
        }
        await createFromTemplate(ui, template, rowsBefore);
        return {template, rowsBefore};
    }
    return ui.fail("this game offers no entity template to select for the Scene overlay");
}

async function sceneOverlayFramesFlowSteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    await noFloatingWindows(ui, host, "every floating window to have closed before the Scene view floats");
    await floatFromTabMenu(ui, FIRST_SCENE_VIEW);
    const floating = await onlyFloatingWindow(ui, host, "the Scene view's window");
    const floatingUi = ui.onPage(floating);
    await showOffscreen(floatingUi, floating, "the floating Scene view's window");
    const created = await createSelectedEntity(ui);
    try {
        const editing = await waitForFrameCarriedSelection(floatingUi, NO_FRAMES, `the Scene overlay to take the selected ${created.template.name}'s bounds from the frames the Scene view presents`);
        await setPlaying(ui, true);
        const playing = await waitForFrameCarriedSelection(floatingUi, (editing.frames ?? NO_FRAMES) + PLAYING_OVERLAY_FRAMES, "the Scene overlay to keep taking the selection's bounds from each presented frame while the game plays");
        note(`editing, the overlay showed ${overlayReportText(editing)}; playing, ${overlayReportText(playing)}`);
    } finally {
        await setPlaying(ui, false);
        await undoCreationFromMenu(ui, created.rowsBefore);
    }
}

const sceneOverlayFramesFlow: SmokeFlow = {
    name: "sceneOverlayFrames",
    budgetMs: PROJECT_BUDGET_MS,
    async run({ui, host, note}) {
        try {
            await sceneOverlayFramesFlowSteps(ui, host, note);
        } finally {
            await setPlaying(ui, false).catch(() => undefined);
            await runFromMenu(ui, "window", COMMANDS.resetLayout).catch(() => undefined);
        }
    },
};

const pivotCenterFlow: SmokeFlow = {
    name: "pivotCenter",
    async run({ui}) {
        const button = toolbarCommand(COMMANDS.pivotCenter);
        const before = await ui.text(button);
        ui.expect(before !== undefined && before.length > 0, "the Pivot/Center button shows no mode");
        await ui.click(button, "the Pivot/Center button");
        await ui.waitFor("the Pivot/Center button to switch mode", async () => await ui.text(button) !== before);
        await ui.click(button, "the Pivot/Center button");
        await ui.waitFor(`the Pivot/Center button to show ${before} again`, async () => await ui.text(button) === before);
    },
};

async function pickSnapStep(ui: SmokeUi, submenu: string): Promise<void> {
    await ui.click(hookSelector(DROPDOWN_HOOK, "snapSteps"), "the snap steps dropdown");
    await ui.waitForVisible(POPUP, "the snap steps menu");
    await ui.click(popupSubmenu(submenu), `the ${submenu} submenu`);
    await ui.waitForVisible(popupCommand(COMMANDS.snapStep), "snap step choices");
}

const snapFlow: SmokeFlow = {
    name: "snap",
    async run({ui}) {
        const snap = toolbarCommand(COMMANDS.snap);
        const before = await ui.attribute(snap, ARIA_PRESSED);
        ui.expect(before === TRUE_TEXT || before === FALSE_TEXT, `the Snap button is not a toggle (aria-pressed ${String(before)})`);
        const flipped = before === TRUE_TEXT ? FALSE_TEXT : TRUE_TEXT;
        await ui.click(snap, "the Snap button");
        await ui.waitForAttribute(snap, ARIA_PRESSED, flipped, "the Snap button");
        await ui.click(snap, "the Snap button");
        await ui.waitForAttribute(snap, ARIA_PRESSED, before, "the Snap button");
        const submenu = MOVE_SNAP_SUBMENU;
        const checked = `${popupCommand(COMMANDS.snapStep)}[${ARIA_CHECKED}="${TRUE_TEXT}"]`;
        const unchecked = `${popupCommand(COMMANDS.snapStep)}[${ARIA_CHECKED}="${FALSE_TEXT}"]`;
        await pickSnapStep(ui, submenu);
        const original = await ui.attribute(checked, CHOICE_HOOK);
        const other = await ui.attribute(unchecked, CHOICE_HOOK);
        ui.expect(original !== null && other !== null, "the move step menu marks no current step or offers no other one");
        await ui.click(`${popupCommand(COMMANDS.snapStep)}${hookSelector(CHOICE_HOOK, other!)}`, "another move step");
        await ui.waitForNone(POPUP, "the snap steps menu");
        await pickSnapStep(ui, submenu);
        await ui.waitForAttribute(checked, CHOICE_HOOK, other, "the checked move step");
        await ui.click(`${popupCommand(COMMANDS.snapStep)}${hookSelector(CHOICE_HOOK, original!)}`, "the original move step");
        await ui.waitForNone(POPUP, "the snap steps menu");
        await pickSnapStep(ui, submenu);
        await ui.waitForAttribute(checked, CHOICE_HOOK, original, "the checked move step after restoring it");
        await closeMenus(ui);
    },
};

const entityTemplatesFlow: SmokeFlow = {
    name: "entityTemplates",
    async run({ui, note}) {
        let created = 0;
        const unavailable: string[] = [];
        for (const template of ENTITY_TEMPLATES) {
            const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
            if (!await menuCommandEnabled(ui, "entity", template.command)) {
                const reason = await ui.attribute(popupCommand(template.command), TITLE_ATTRIBUTE);
                ui.expect(reason !== null && reason.length > 0, `${template.name} is disabled without saying why`);
                unavailable.push(template.name);
                await closeMenus(ui);
                continue;
            }
            await createFromTemplate(ui, template, rowsBefore);
            await undoCreation(ui, rowsBefore);
            created++;
        }
        ui.expect(created > 0, "no entity template can be created in this project");
        if (unavailable.length > 0) note(`not offered by this game: ${unavailable.join(", ")}`);
    },
};

const spritePatternFlow: SmokeFlow = {
    name: "spritePattern",
    async run({ui, note}) {
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        if (!await menuCommandEnabled(ui, "entity", SPRITE_TEMPLATE.command)) {
            await closeMenus(ui);
            note(`this game offers no ${SPRITE_TEMPLATE.name}, so no inline sprite pattern was edited`);
            return;
        }
        await createFromTemplate(ui, SPRITE_TEMPLATE, rowsBefore);
        const rows = INSPECTOR_TEXT_LINES_FIELD;
        const rowsText = async (): Promise<string | null> => await ui.read<string | null>(`document.querySelector(${JSON.stringify(rows)})?.value ?? null`);
        await ui.waitForVisible(rows, "the new sprite's pattern rows in the inspector");
        const templateRows = await rowsText();
        ui.expect(templateRows !== null && templateRows.length > 0 && templateRows !== EDITED_PATTERN_ROW, `the new sprite's pattern rows are ${JSON.stringify(templateRows)}`);
        await ui.click(rows, "the pattern rows");
        await ui.waitForFocus(rows, "the pattern rows");
        await ui.press(SELECT_ALL_CHORD);
        await ui.type(EDITED_PATTERN_ROW);
        await ui.press(TAB_CHORD);
        await ui.waitFor("the edited pattern rows to stay after leaving the field", async () => await rowsText() === EDITED_PATTERN_ROW);
        await runFromMenu(ui, "edit", COMMANDS.undo);
        await ui.waitFor("Undo to bring back the template's pattern rows", async () => await rowsText() === templateRows);
        await runFromMenu(ui, "edit", COMMANDS.redo);
        await ui.waitFor("Redo to bring back the edited pattern rows", async () => await rowsText() === EDITED_PATTERN_ROW);
        await runFromMenu(ui, "edit", COMMANDS.undo);
        await ui.waitFor("Undo to bring back the template's pattern rows again", async () => await rowsText() === templateRows);
        await runFromMenu(ui, "edit", COMMANDS.undo);
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after undoing the sprite");
    },
};

async function createFirstOfferedTemplate(ui: SmokeUi, rowsBefore: number): Promise<TemplateCommand | undefined> {
    for (const template of ENTITY_TEMPLATES) {
        if (await menuCommandEnabled(ui, "entity", template.command)) {
            await createFromTemplate(ui, template, rowsBefore);
            return template;
        }
        await closeMenus(ui);
    }
    return undefined;
}

const inspectorSystemsFlow: SmokeFlow = {
    name: "inspectorSystems",
    async run({ui, note}) {
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        const template = await createFirstOfferedTemplate(ui, rowsBefore);
        if (template === undefined) {
            note("this game offers no entity template, so no entity's systems were listed");
            return;
        }
        await ui.waitForVisible(INSPECTOR_SYSTEMS_TOGGLE, "the Systems section of the inspector");
        await ui.click(INSPECTOR_SYSTEMS_TOGGLE, "the Systems section toggle");
        await ui.waitForVisible(inspectorSystem(TRANSFORM_SYSTEM_NAME), `${TRANSFORM_SYSTEM_NAME} among the systems acting on the new ${template.name}`);
        await ui.click(INSPECTOR_SYSTEMS_TOGGLE, "the Systems section toggle again");
        await ui.waitForNone(inspectorSystem(TRANSFORM_SYSTEM_NAME), "the collapsed Systems section to hide its rows");
        await undoCreation(ui, rowsBefore);
    },
};

function inspectorSystem(name: string): string {
    return `${dockPanel("inspector")} ${hookSelector(INSPECTOR_SYSTEM_HOOK, name)}`;
}

function inspectorComponent(typeName: string): string {
    return `${dockPanel("inspector")} ${hookSelector(INSPECTOR_COMPONENT_HOOK, typeName)}`;
}

function inspectorField(typeName: string, key: string): string {
    return `${inspectorComponent(typeName)} ${hookSelector(INSPECTOR_FIELD_HOOK, key)}`;
}

function addComponentChoice(typeName: string): string {
    return `${dockPanel("inspector")} ${hookSelector(ADD_COMPONENT_CHOICE_HOOK, typeName)}`;
}

function inputValuesScript(selector: string): string {
    return `[...document.querySelectorAll(${JSON.stringify(selector)})].map(input => input.value)`;
}

function sameTexts(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((text, index) => text === b[index]);
}

async function enterNumber(ui: SmokeUi, input: string, text: string, description: string): Promise<void> {
    await ui.click(input, description);
    await ui.waitForFocus(input, description);
    await ui.press(SELECT_ALL_CHORD);
    await ui.type(text);
    await ui.press(TAB_CHORD);
    await ui.waitFor(`${description} to show ${text}`, async () => Number((await ui.read<string[]>(inputValuesScript(input)))[0]) === Number(text));
}

async function chooseOption(ui: SmokeUi, select: string, value: string): Promise<void> {
    ui.expect(await ui.read<boolean>(chooseOptionScript(select, value)), `no ${select} to choose ${value} in`);
}

async function searchAddComponent(ui: SmokeUi, typeName: string): Promise<void> {
    await ui.click(`${dockPanel("inspector")} ${hookSelector(ADD_COMPONENT_HOOK)}`, "the inspector's Add Component button");
    await ui.waitFor("Add Component to list components", async () => await ui.visibleCount(ADD_COMPONENT_CHOICES) > 0);
    await ui.type(typeName);
    await ui.waitForVisible(addComponentChoice(typeName), `${typeName} in Add Component`);
}

async function chooseAddComponent(ui: SmokeUi, typeName: string): Promise<void> {
    await ui.click(addComponentChoice(typeName), `${typeName} in Add Component`);
    await ui.waitForVisible(inspectorComponent(typeName), `the ${typeName} component in the inspector`);
}

async function createTweenTarget(ui: SmokeUi, rowsBefore: number): Promise<string> {
    if (await menuCommandEnabled(ui, "entity", SPRITE_TEMPLATE.command)) {
        await createFromTemplate(ui, SPRITE_TEMPLATE, rowsBefore);
        return SPRITE_TEMPLATE.name;
    }
    await ui.click(popupCommand(COMMANDS.createEmpty), "Create Empty");
    await ui.waitForCount(ENTITY_ROWS, rowsBefore + 1, "hierarchy entity rows");
    await ui.waitFor(`the new ${EMPTY_ENTITY_NAME} to be selected in the hierarchy`, async () => (await ui.texts(SELECTED_ENTITY_ROWS)).includes(EMPTY_ENTITY_NAME));
    return EMPTY_ENTITY_NAME;
}

async function tweenPreviewFlowSteps(ui: SmokeUi, note: (text: string) => void): Promise<void> {
    const position = `${inspectorField("LocalPosition", "xyz")} ${NUMBER_FIELD_INPUT}`;
    const tweenTo = `${inspectorField(TWEEN_TYPE, "to")} ${NUMBER_FIELD_INPUT}`;
    const duration = `${inspectorField(TWEEN_TYPE, "durationMs")} ${NUMBER_FIELD_INPUT}`;
    const ease = `${inspectorField(TWEEN_TYPE, "ease")} select`;
    const preview = `${dockPanel("inspector")} ${hookSelector(COMMAND_HOOK, COMMANDS.previewTweens)}`;
    const positionTexts = async (): Promise<string[]> => await ui.read<string[]>(inputValuesScript(position));
    const easeText = async (): Promise<string | null> => await ui.read<string | null>(`document.querySelector(${JSON.stringify(ease)})?.value ?? null`);

    await searchAddComponent(ui, TWEEN_TYPE);
    await ui.waitFor(`Add Component to list only ${TWEEN_TYPE} for its name`, async () => await ui.visibleCount(ADD_COMPONENT_CHOICES) === 1);
    ui.expect(await ui.visibleCount(addComponentChoice(TWEEN_CURVE_TYPE)) === 0, `Add Component offers ${TWEEN_CURVE_TYPE}, which the tween's ease manages`);
    await chooseAddComponent(ui, TWEEN_TYPE);
    await enterNumber(ui, tweenTo, TWEEN_TO_X_TEXT, `${TWEEN_TYPE}.to x`);
    await enterNumber(ui, duration, TWEEN_DURATION_MS_TEXT, `${TWEEN_TYPE}.durationMs`);
    await ui.waitForVisible(position, "the entity's position in the inspector");
    const start = await positionTexts();

    await ui.waitForAttribute(preview, DISABLED_ATTRIBUTE, null, "the inspector's Preview button");
    await ui.click(preview, "the inspector's Preview button");
    await ui.waitForAttribute(preview, ARIA_PRESSED, TRUE_TEXT, "the Preview button while the tween plays");
    let moved: string[] = start;
    await ui.waitFor("the entity's position to move during the preview", async () => !sameTexts(moved = await positionTexts(), start));
    await ui.waitForAttribute(preview, ARIA_PRESSED, FALSE_TEXT, "the Preview button once the preview ended by itself");
    let restored: string[] = [];
    await ui.waitFor(`the position to return to ${start.join(", ")} after the preview`, async () => sameTexts(restored = await positionTexts(), start))
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; it shows ${restored.join(", ")}`));
    note(`the position moved from ${start.join(", ")} through ${moved.join(", ")} and came back`);

    await chooseOption(ui, ease, CURVE_EASE);
    await ui.waitForVisible(inspectorComponent(TWEEN_CURVE_TYPE), `${TWEEN_CURVE_TYPE} once the ease is ${CURVE_EASE}`);
    await chooseOption(ui, ease, LINEAR_EASE);
    await ui.waitForNone(inspectorComponent(TWEEN_CURVE_TYPE), `${TWEEN_CURVE_TYPE} once the ease is ${LINEAR_EASE}`);
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await ui.waitForVisible(inspectorComponent(TWEEN_CURVE_TYPE), `${TWEEN_CURVE_TYPE} back after one Undo`);
    await ui.waitFor(`the ease to show ${CURVE_EASE} after one Undo`, async () => await easeText() === CURVE_EASE);
}

async function onNewTweenTarget(ui: SmokeUi, note: (text: string) => void, steps: () => Promise<void>): Promise<void> {
    await runFromMenu(ui, "window", COMMANDS.showInspector);
    await ui.waitForVisible(dockPanel("inspector"), "the inspector");
    await runFromMenu(ui, "edit", COMMANDS.undoHistory);
    const current = `${dockPanel("history")} ${hookSelector(HISTORY_STATE_HOOK, "current")}`;
    await ui.waitForVisible(current, "the current history step");
    const startDepth = Number(await ui.attribute(current, HISTORY_STEP_HOOK));
    const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
    const created = await createTweenTarget(ui, rowsBefore);
    note(`tweened a new ${created}`);
    try {
        await steps();
    } finally {
        await ui.click(`${dockPanel("history")} ${hookSelector(HISTORY_STEP_HOOK, startDepth)}`, "the history step before the flow");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after jumping back");
    }
}

const tweenPreviewFlow: SmokeFlow = {
    name: "tweenPreview",
    async run({ui, note}) {
        await onNewTweenTarget(ui, note, () => tweenPreviewFlowSteps(ui, note));
    },
};

function curveKeyPointsOf(text: string | null): SmokeElementPoint[] {
    if (text === null || text.length === 0) return [];
    return text.split(CURVE_KEY_POINTS_SEPARATOR).map(pair => {
        const [x, y] = pair.split(CURVE_KEY_POINT_AXIS_SEPARATOR).map(Number);
        return {x, y};
    });
}

function sameNumbers(a: readonly number[], b: readonly number[]): boolean {
    return a.length === b.length && a.every((value, index) => value === b[index]);
}

async function curveEditorFlowSteps(ui: SmokeUi, note: (text: string) => void): Promise<void> {
    const ease = `${inspectorField(CURVE_TWEEN_TYPE, "ease")} select`;
    const curveField = inspectorField(CURVE_COMPANION_TYPE, CURVE_FIELD_KEY);
    const graph = `${curveField} ${hookSelector(CURVE_EDITOR_HOOK, CURVE_FIELD_EDITOR)} canvas`;
    const keyInputs = `${curveField} ${NUMBER_FIELD_INPUT}`;
    const keyNumbers = async (): Promise<number[]> => (await ui.read<string[]>(inputValuesScript(keyInputs))).map(Number);

    await searchAddComponent(ui, CURVE_TWEEN_TYPE);
    await chooseAddComponent(ui, CURVE_TWEEN_TYPE);
    await chooseOption(ui, ease, CURVE_EASE);
    await ui.waitForVisible(inspectorComponent(CURVE_COMPANION_TYPE), `${CURVE_COMPANION_TYPE} once the ease is ${CURVE_EASE}`);
    await ui.waitFor(`${CURVE_COMPANION_TYPE}.${CURVE_FIELD_KEY} to hold the linear default keys`, async () => sameNumbers(await keyNumbers(), LINEAR_CURVE_KEY_NUMBERS));
    await ui.waitForVisible(graph, "the curve editor's graph");
    await ui.hover(graph, "the curve editor's graph");
    let points: SmokeElementPoint[] = [];
    await ui.waitFor("the curve editor to draw both keys", async () => (points = curveKeyPointsOf(await ui.attribute(graph, CURVE_KEY_POINTS_HOOK))).length === LINEAR_CURVE_KEY_COUNT);
    const last = points[points.length - 1];
    await ui.drag(graph, graph, "dragging the last curve key down", {x: last.x, y: Math.min(last.y + CURVE_KEY_DRAG_DOWN_FRACTION, MAX_CURVE_DRAG_END_FRACTION)}, last);
    let dragged: number[] = [];
    await ui.waitFor("the dragged key's value to drop below 1", async () => (dragged = await keyNumbers())[LAST_CURVE_KEY_VALUE_INDEX] < LINEAR_CURVE_END_VALUE);
    note(`dragged the last curve key down to ${dragged[LAST_CURVE_KEY_VALUE_INDEX]}`);

    await ui.click(`${curveField} ${hookSelector(CURVE_PRESET_HOOK, CURVE_PRESET)}`, `the ${CURVE_PRESET} curve preset`);
    await ui.waitFor(`the keys to become the ${CURVE_PRESET} preset`, async () => sameNumbers(await keyNumbers(), EASE_IN_CURVE_KEY_NUMBERS));
    await runFromMenu(ui, "edit", COMMANDS.undo);
    let restored: number[] = [];
    await ui.waitFor("one Undo to bring back the dragged keys", async () => sameNumbers(restored = await keyNumbers(), dragged))
        .catch(error => ui.fail(`${error instanceof Error ? error.message : String(error)}; the keys are ${restored.join(", ")}, the drag left ${dragged.join(", ")}`));
    note(`the ${CURVE_PRESET} preset replaced the keys and one Undo took it back`);
}

const curveEditorFlow: SmokeFlow = {
    name: "curveEditor",
    async run({ui, note}) {
        await onNewTweenTarget(ui, note, () => curveEditorFlowSteps(ui, note));
    },
};

const localGlobalFlow: SmokeFlow = {
    name: "localGlobal",
    async run({ui, note}) {
        const handles = toolbarCommand(COMMANDS.localGlobal);
        const move = toolbarCommand(COMMANDS.moveTool);
        await ui.click(move, "the Move tool");
        await ui.waitForAttribute(move, ARIA_PRESSED, TRUE_TEXT, "the Move tool");
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        if (!await menuCommandEnabled(ui, "entity", ROTATED_TEMPLATE.command)) {
            await closeMenus(ui);
            ui.expect(await ui.attribute(handles, DISABLED_ATTRIBUTE) !== null, "Local/Global is enabled without a rotated selection");
            note(`this game offers no ${ROTATED_TEMPLATE.name}, so only the disabled Local/Global button was checked`);
            return;
        }
        await createFromTemplate(ui, ROTATED_TEMPLATE, rowsBefore);
        await ui.waitFor("Local/Global to be enabled for the rotated selection", async () => await ui.attribute(handles, DISABLED_ATTRIBUTE) === null);
        const before = await ui.text(handles);
        await ui.click(handles, "the Local/Global button");
        await ui.waitFor("the Local/Global button to switch", async () => await ui.text(handles) !== before);
        await ui.click(handles, "the Local/Global button");
        await ui.waitFor(`the Local/Global button to show ${String(before)} again`, async () => await ui.text(handles) === before);
        await undoCreation(ui, rowsBefore);
    },
};

const undoHistoryFlow: SmokeFlow = {
    name: "undoHistory",
    async run({ui}) {
        await runFromMenu(ui, "edit", COMMANDS.undoHistory);
        await ui.waitForAttribute(dockTab("history"), ARIA_SELECTED, TRUE_TEXT, "the history tab");
        const steps = `${dockPanel("history")} ${hookSelector(HISTORY_STEP_HOOK)}`;
        const current = `${dockPanel("history")} ${hookSelector(HISTORY_STATE_HOOK, "current")}`;
        const undone = `${dockPanel("history")} ${hookSelector(HISTORY_STATE_HOOK, "undone")}`;
        await ui.waitForVisible(current, "the current history step");
        const startDepth = Number(await ui.attribute(current, HISTORY_STEP_HOOK));
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        const createEmpty = `${dockPanel("hierarchy")} ${hookSelector(COMMAND_HOOK, COMMANDS.createEmpty)}`;
        for (const depth of [startDepth + 1, startDepth + 2]) {
            await ui.click(createEmpty, "the hierarchy's Create button");
            await ui.waitForAttribute(current, HISTORY_STEP_HOOK, String(depth), "the current history step");
        }
        await ui.waitForCount(ENTITY_ROWS, rowsBefore + 2, "hierarchy entity rows");
        await ui.waitForCount(undone, 0, "undone history steps");
        await ui.click(`${steps}${hookSelector(HISTORY_STEP_HOOK, startDepth)}`, "the history step before both edits");
        await ui.waitForAttribute(current, HISTORY_STEP_HOOK, String(startDepth), "the current history step");
        await ui.waitForCount(undone, 2, "undone history steps");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after jumping back");
        await ui.click(`${steps}${hookSelector(HISTORY_STEP_HOOK, startDepth + 2)}`, "the last history step");
        await ui.waitForAttribute(current, HISTORY_STEP_HOOK, String(startDepth + 2), "the current history step");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore + 2, "hierarchy entity rows after jumping forward");
        await ui.click(`${steps}${hookSelector(HISTORY_STEP_HOOK, startDepth)}`, "the history step before both edits");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "hierarchy entity rows after jumping back again");
    },
};

const sceneTabsFlow: SmokeFlow = {
    name: "sceneTabs",
    async run({ui, note}) {
        const startTabs = await ui.visibleCount(SCENE_TABS);
        const firstKey = await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK);
        ui.expect(firstKey !== null, "no scene tab is active");
        const rowsBefore = await ui.visibleCount(ENTITY_ROWS);
        await runFromMenu(ui, "file", COMMANDS.newScene);
        await ui.waitForCount(SCENE_TABS, startTabs + 1, "scene tabs");
        await ui.waitFor("the new scene's tab to be active", async () => await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK) !== firstKey);
        const newKey = (await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK))!;
        await ui.waitForCount(ENTITY_ROWS, 0, "entity rows of the new empty scene");
        await ui.click(sceneTab(firstKey!), "the first scene tab");
        await ui.waitForAttribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK, firstKey, "the active scene tab");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "entity rows of the first scene");
        await runFromMenu(ui, "file", COMMANDS.openScene);
        await ui.waitForVisible(CHOICE_POPUP, "the scene chooser");
        const prefabChoice = `${CHOICE_POPUP} ${hookSelector(CHOICE_VALUE_HOOK)}[${CHOICE_VALUE_HOOK}$="${PREFAB_SUFFIX}"]`;
        await ui.waitFor("the scene chooser to list files", async () => await ui.visibleCount(`${CHOICE_POPUP} ${hookSelector(CHOICE_VALUE_HOOK)}`) > 0);
        if (await ui.visibleCount(prefabChoice) === 0) {
            await ui.press(ESCAPE_CHORD);
            await ui.waitForNone(CHOICE_POPUP, "the scene chooser");
            note("the project has no prefab to open in a tab");
        } else {
            await ui.click(prefabChoice, "a prefab in the scene chooser");
            await ui.waitForCount(SCENE_TABS, startTabs + 2, "scene tabs");
            await ui.waitForVisible(PREFAB_BREADCRUMB, "the prefab breadcrumb");
            const prefabKey = (await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK))!;
            ui.expect(prefabKey !== firstKey && prefabKey !== newKey, "the prefab did not open in its own tab");
            await ui.click(`${sceneTab(prefabKey)} ${hookSelector(SCENE_TAB_CLOSE_HOOK)}`, "the prefab tab's close button");
            await ui.waitForCount(SCENE_TABS, startTabs + 1, "scene tabs after closing the prefab");
            await ui.waitForNone(PREFAB_BREADCRUMB, "the prefab breadcrumb");
        }
        await ui.click(`${sceneTab(newKey)} ${hookSelector(SCENE_TAB_CLOSE_HOOK)}`, "the new scene tab's close button");
        await ui.waitForCount(SCENE_TABS, startTabs, "scene tabs after closing the new scene");
        await ui.waitForAttribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK, firstKey, "the active scene tab");
        await ui.waitForCount(ENTITY_ROWS, rowsBefore, "entity rows of the first scene");
    },
};

const consoleFlow: SmokeFlow = {
    name: "console",
    async run({ui}) {
        const play = toolbarCommand(COMMANDS.play);
        const warnings = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK, "warn")}`;
        const repeat = `${warnings} ${hookSelector(CONSOLE_REPEAT_HOOK)}`;
        const collapse = `${dockPanel("console")} ${hookSelector(CONSOLE_ACTION_HOOK, "collapse")}`;
        const search = `${dockPanel("console")} ${hookSelector(CONSOLE_SEARCH_HOOK)}`;
        const warnFilter = `${dockPanel("console")} ${hookSelector(CONSOLE_LEVEL_HOOK, "warn")}`;
        const entries = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK)}`;
        await showDockTab(ui, "console");
        await ui.click(`${dockPanel("console")} ${hookSelector(CONSOLE_ACTION_HOOK, "clear")}`, "the console's Clear button");
        await ui.waitForCount(entries, 0, "console entries after Clear");
        await ui.click(play, "the Play button");
        await ui.waitForAttribute(play, ARIA_PRESSED, TRUE_TEXT, "the Play button");
        await ui.click(search, "the console search");
        await ui.waitForFocus(search, "the console search");
        await ui.press(SELECT_ALL_CHORD);
        await ui.type(SAVE_WHILE_PLAYING_SEARCH);
        for (let press = 0; press < SAVE_WHILE_PLAYING_PRESSES; press++) await ui.press(SAVE_CHORD);
        await ui.click(play, "the Stop button");
        await ui.waitForAttribute(play, ARIA_PRESSED, FALSE_TEXT, "the Play button");
        await showDockTab(ui, "console");
        await ui.waitForCount(warnings, SAVE_WHILE_PLAYING_PRESSES, "warnings about saving while playing");
        await ui.click(collapse, "the console's Collapse button");
        await ui.waitForAttribute(collapse, ARIA_PRESSED, TRUE_TEXT, "the Collapse button");
        await ui.waitForCount(warnings, 1, "collapsed warnings");
        await ui.waitFor(`the collapsed warning to count ${SAVE_WHILE_PLAYING_PRESSES}`, async () => await ui.text(repeat) === String(SAVE_WHILE_PLAYING_PRESSES));
        await ui.click(warnFilter, "the Warnings filter");
        await ui.waitForAttribute(warnFilter, ARIA_PRESSED, FALSE_TEXT, "the Warnings filter");
        await ui.waitForCount(warnings, 0, "warnings with the Warnings filter off");
        await ui.click(warnFilter, "the Warnings filter");
        await ui.waitForCount(warnings, 1, "warnings with the Warnings filter on");
        await ui.click(collapse, "the console's Collapse button");
        await ui.waitForCount(warnings, SAVE_WHILE_PLAYING_PRESSES, "expanded warnings");
        await ui.click(search, "the console search");
        await ui.press(SELECT_ALL_CHORD);
        await ui.type(NO_MATCH_SEARCH);
        await ui.waitForCount(entries, 0, "console entries matching nonsense");
        await ui.press(SELECT_ALL_CHORD);
        await ui.press(BACKSPACE_CHORD);
        await ui.waitFor("the messages to show again with the search cleared", async () => await ui.visibleCount(entries) >= SAVE_WHILE_PLAYING_PRESSES);
    },
};

async function editableDataAsset(ui: SmokeUi): Promise<string | undefined> {
    const items = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK)}`;
    const count = await ui.visibleCount(items);
    for (let index = 0; index < count; index++) {
        const paths = await ui.read<string[]>(`[...document.querySelectorAll(${JSON.stringify(items)})].map(item => item.getAttribute(${JSON.stringify(DATA_ASSET_HOOK)}))`);
        const path = paths[index];
        const item = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, path)}`;
        await ui.click(item, `the data asset ${path}`);
        await ui.waitForAttribute(item, ARIA_SELECTED, TRUE_TEXT, `the data asset ${path}`);
        const fields = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_FIELDS_HOOK, path)}`;
        const opened = await ui.waitFor(`the fields of ${path}`, () => ui.isVisible(fields), FIELDS_OPEN_TIMEOUT_MS).then(() => true, () => false);
        if (opened && await ui.isVisible(`${fields} ${ENABLED_NUMBER_FIELD}`)) return path;
    }
    return undefined;
}

const audioFlow: SmokeFlow = {
    name: "audio",
    async run({ui, note}) {
        if (!((await ui.text(EDITOR_TITLE)) ?? "").includes(AUDIO_GALLERY_NAME)) {
            note(`only the ${AUDIO_GALLERY_NAME} project is checked for audio`);
            return;
        }
        note(await playbackSteps(ui));
        note(await clipSteps(ui));
    },
};

const dataAssetsFlow: SmokeFlow = {
    name: "dataAssets",
    async run({ui}) {
        await runFromMenu(ui, "window", COMMANDS.showDataAssets);
        await ui.waitForAttribute(dockTab("assets"), ARIA_SELECTED, TRUE_TEXT, "the data assets tab");
        const items = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK)}`;
        await ui.waitFor("the project's data assets to be listed", async () => await ui.visibleCount(items) > 0);
        const path = await editableDataAsset(ui);
        ui.expect(path !== undefined, "no listed data asset has a number field to edit");
        const item = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, path)}`;
        const field = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_FIELDS_HOOK, path)} ${ENABLED_NUMBER_FIELD}`;
        const save = `${dockPanel("assets")} ${hookSelector(DATA_ASSETS_ACTION_HOOK, "save")}`;
        const revert = `${dockPanel("assets")} ${hookSelector(DATA_ASSETS_ACTION_HOOK, "revert")}`;
        const valueScript = `document.querySelector(${JSON.stringify(field)})?.value ?? null`;
        const before = await ui.read<string | null>(valueScript);
        await ui.click(field, "the first number field");
        await ui.waitForFocus(field, "the first number field");
        await ui.press(STEP_UP_CHORD);
        await ui.waitFor("the data asset to be marked changed", async () => await ui.attribute(item, DATA_ASSET_DIRTY_HOOK) !== null);
        await ui.waitForAttribute(save, DISABLED_ATTRIBUTE, null, "the Save button");
        ui.expect(await ui.read<string | null>(valueScript) !== before, "stepping the number field did not change it");
        await ui.click(revert, "the Revert button");
        await ui.waitFor("the data asset to be unchanged again", async () => await ui.attribute(item, DATA_ASSET_DIRTY_HOOK) === null);
        await ui.waitFor("the field to show the saved value", async () => await ui.read<string | null>(valueScript) === before);
        ui.expect(await ui.attribute(save, DISABLED_ATTRIBUTE) !== null, "Save stays enabled after Revert");
    },
};

function projectApiScript(body: string): string {
    return `(async () => {
        const project = new URLSearchParams(location.search).get(${JSON.stringify(PROJECT_QUERY_PARAMETER)}) ?? "";
        const opened = await fetch(${JSON.stringify(projectApiUrl("open"))}, {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({path: project})});
        if (!opened.ok) throw new Error("the project server did not open " + project + ": " + opened.status);
        const projectBase = ${JSON.stringify(PROJECT_API_PREFIX)} + encodeURIComponent((await opened.json()).id) + "/";
        const request = async (route, init = {}) => {
            const response = await fetch(projectBase + route, {cache: "no-store", ...init});
            if (!response.ok) throw new Error(route + " answered " + response.status + ": " + await response.text());
            return response;
        };
        ${body}
    })()`;
}

function projectFileRouteText(path: string): string {
    return JSON.stringify(`file/${projectFileRoute(path)}`);
}

function readProjectFileBytesScript(path: string): string {
    return projectApiScript(`return [...new Uint8Array(await (await request(${projectFileRouteText(path)})).arrayBuffer())];`);
}

function readProjectFileTextScript(path: string): string {
    return projectApiScript(`return await (await request(${projectFileRouteText(path)})).text();`);
}

function writeProjectFileBytesScript(path: string, bytes: readonly number[]): string {
    return projectApiScript(`await request(${projectFileRouteText(path)}, {method: "PUT", headers: {"Content-Type": "application/octet-stream"}, body: new Uint8Array(${JSON.stringify(bytes)})}); return true;`);
}

function generatedTextsScript(): string {
    return projectApiScript(`
        const entries = await (await request("files")).json();
        const paths = entries.filter(entry => entry.kind === "file" && entry.path.startsWith(${JSON.stringify(GENERATED_FOLDER_PREFIX)})).map(entry => entry.path).sort();
        const texts = {};
        for (const path of paths) texts[path] = (await (await request("file/" + path.split("/").map(encodeURIComponent).join("/"))).text()).replace(/\\r\\n/g, "\\n");
        return texts;
    `);
}

function chooseOptionScript(selector: string, value: string): string {
    return `(() => {
        const select = document.querySelector(${JSON.stringify(selector)});
        if (select === null || ![...select.options].some(option => option.value === ${JSON.stringify(value)})) return false;
        select.value = ${JSON.stringify(value)};
        select.dispatchEvent(new Event("change", {bubbles: true}));
        return true;
    })()`;
}

function sameTextsByPath(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>): boolean {
    const paths = Object.keys(a);
    return paths.length === Object.keys(b).length && paths.every(path => a[path] === b[path]);
}

function inputMapActionPart(selector: string): string {
    return `${PROJECT_SETTINGS} ${hookSelector(INPUT_MAP_ACTION_HOOK, FIRST_INPUT_ACTION)} ${selector}`;
}

async function addBindingThrough(ui: SmokeUi, kind: InputMapAddKind, value: string, chip: string): Promise<void> {
    const select = inputMapActionPart(hookSelector(INPUT_MAP_ADD_HOOK, kind));
    await ui.waitForVisible(select, `the first action's ${kind} select`);
    ui.expect(await ui.read<boolean>(chooseOptionScript(select, value)), `the ${kind} select has no ${value} option`);
    await ui.waitForVisible(inputMapActionPart(hookSelector(INPUT_MAP_BINDING_HOOK, chip)), `the ${chip} binding on the first action`);
}

function savedPadBindingsProblem(text: string): string | undefined {
    const action = (JSON.parse(text) as {fields?: {actions?: {gamepadButtons?: unknown, gamepadAxes?: unknown}[]}}).fields?.actions?.[FIRST_INPUT_ACTION];
    const buttons = action?.gamepadButtons;
    const axes = action?.gamepadAxes;
    if (!Array.isArray(buttons) || !buttons.includes(BOUND_PAD_BUTTON)) return `the first action's gamepadButtons are ${JSON.stringify(buttons)}, without ${BOUND_PAD_BUTTON}`;
    const boundAxis = Array.isArray(axes) && axes.some(axis => JSON.stringify(axis) === JSON.stringify({axis: BOUND_PAD_STICK.axis, direction: BOUND_PAD_STICK.direction, threshold: DEFAULT_GAMEPAD_AXIS_THRESHOLD}));
    return boundAxis ? undefined : `the first action's gamepadAxes are ${JSON.stringify(axes)}, without ${BOUND_PAD_STICK.text}`;
}

const inputMapGamepadFlow: SmokeFlow = {
    name: "inputMapGamepad",
    budgetMs: INPUT_MAP_BUDGET_MS,
    async run({ui, note}) {
        const save = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_ACTION_HOOK, "save" satisfies ProjectSettingsAction)}`;
        const close = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_ACTION_HOOK, "close" satisfies ProjectSettingsAction)}`;
        const pathLabel = `${PROJECT_SETTINGS} ${hookSelector(INPUT_MAP_PATH_HOOK)}`;
        await runFromMenu(ui, "file", COMMANDS.projectSettings);
        await ui.waitForVisible(PROJECT_SETTINGS, "the Project Settings window");
        await ui.click(`${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_TAB_HOOK, INPUT_MAP_TAB)}`, "the Input Map tab");
        const createButton = `${PROJECT_SETTINGS} ${hookSelector(INPUT_MAP_CREATE_HOOK)}`;
        await ui.waitFor("the Input Map tab to show the input map's path or its Create button", async () => await ui.isVisible(pathLabel) || await ui.isVisible(createButton));
        if (await ui.isVisible(createButton)) {
            note(`the project has no input map; the Input Map tab offers to create ${await ui.attribute(createButton, INPUT_MAP_CREATE_HOOK)}`);
            await ui.click(close, "the Project Settings Close button");
            await ui.waitForNone(PROJECT_SETTINGS, "the Project Settings window");
            return;
        }
        await ui.waitForVisible(`${PROJECT_SETTINGS} ${hookSelector(INPUT_MAP_ACTION_HOOK, FIRST_INPUT_ACTION)}`, "the first input action");
        const path = await ui.attribute(pathLabel, INPUT_MAP_PATH_HOOK) ?? ui.fail("the Input Map tab names no input map file");
        const original = await ui.read<number[]>(readProjectFileBytesScript(path));
        const generatedBefore = await ui.read<Record<string, string>>(generatedTextsScript());
        try {
            await addBindingThrough(ui, "padButton", BOUND_PAD_BUTTON, `Pad ${BOUND_PAD_BUTTON}`);
            await addBindingThrough(ui, "padStick", BOUND_PAD_STICK.text, BOUND_PAD_STICK.text);
            await ui.waitForAttribute(save, DISABLED_ATTRIBUTE, null, "the Save button");
            await ui.click(save, "the Project Settings Save button");
            await ui.waitFor("the input map to be saved", async () => await ui.attribute(save, DISABLED_ATTRIBUTE) !== null);
            const problem = savedPadBindingsProblem(await ui.read<string>(readProjectFileTextScript(path)));
            if (problem !== undefined) ui.fail(`${path} read back through the project server: ${problem}`);
            if (Object.values(generatedBefore).some(text => text.includes(GAMEPAD_SYSTEMS_SPREAD))) {
                note(`generated/ already brought the gamepad systems before pad bindings were saved to ${path}`);
            } else {
                const generatedChanged = await ui.waitFor("generated/ to pick up the pad bindings", async () => !sameTextsByPath(await ui.read<Record<string, string>>(generatedTextsScript()), generatedBefore), GENERATE_TIMEOUT_MS).then(() => true, () => false);
                note(generatedChanged ? `saving pad bindings to ${path} regenerated generated/` : `generated/ did not change within ${GENERATE_TIMEOUT_MS} ms of saving pad bindings to ${path}`);
            }
        } finally {
            await ui.read<boolean>(writeProjectFileBytesScript(path, original));
        }
        await ui.waitFor(`${path} to hold its original bytes again`, async () => JSON.stringify(await ui.read<number[]>(readProjectFileBytesScript(path))) === JSON.stringify(original));
        await ui.waitFor("generated/ to match the original input map again", async () => sameTextsByPath(await ui.read<Record<string, string>>(generatedTextsScript()), generatedBefore), GENERATE_TIMEOUT_MS);
        await ui.waitForNone(inputMapActionPart(hookSelector(INPUT_MAP_BINDING_HOOK, BOUND_PAD_STICK.text)), "the restored input map's first action without the pad stick binding");
        await ui.click(close, "the Project Settings Close button");
        await ui.waitForNone(PROJECT_SETTINGS, "the Project Settings window");
    },
};

async function setPlayClients(ui: SmokeUi, count: number): Promise<void> {
    const save = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_ACTION_HOOK, "save" satisfies ProjectSettingsAction)}`;
    const close = `${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_ACTION_HOOK, "close" satisfies ProjectSettingsAction)}`;
    await runFromMenu(ui, "file", COMMANDS.projectSettings);
    await ui.waitForVisible(PROJECT_SETTINGS, "the Project Settings window");
    await ui.click(NETWORK_SETTINGS_TAB, "the Network tab");
    await ui.waitForVisible(CLIENT_COUNT_INPUT, "the Clients field on the Network tab");
    await ui.click(CLIENT_COUNT_INPUT, "the Clients field");
    for (let press = 0; press < CLIENT_COUNT_CLEARING_PRESSES; press++) await ui.press(BACKSPACE_CHORD);
    await ui.type(String(count));
    await ui.waitFor(`the Clients field to read ${count}`, async () => sameTexts(await ui.read<string[]>(inputValuesScript(CLIENT_COUNT_INPUT)), [String(count)]));
    const networkTabDirty = async (): Promise<boolean> => (await ui.text(NETWORK_SETTINGS_TAB) ?? "").endsWith(DIRTY_TAB_MARKER);
    if (await networkTabDirty()) {
        await ui.waitForAttribute(save, DISABLED_ATTRIBUTE, null, "the Save button");
        await ui.click(save, "the Project Settings Save button");
        await ui.waitFor("the network play settings to be saved", async () => !await networkTabDirty());
    }
    await ui.click(close, "the Project Settings Close button");
    await ui.waitForNone(PROJECT_SETTINGS, "the Project Settings window").catch(async error => {
        const tabs = await ui.texts(`${PROJECT_SETTINGS} ${hookSelector(PROJECT_SETTINGS_TAB_HOOK)}`);
        const fields = await ui.read<string[]>(inputValuesScript(`${PROJECT_SETTINGS} ${hookSelector(NETWORK_SETTING_HOOK)}`));
        const prompts = await ui.texts(modal("choice"));
        ui.fail(`${error instanceof Error ? error.message : String(error)}; tabs ${JSON.stringify(tabs)}, network fields ${JSON.stringify(fields)}, prompts ${JSON.stringify(prompts)}`);
    });
}

async function multiplayerPlaySteps(ui: SmokeUi, host: SmokeHost, note: (text: string) => void): Promise<void> {
    await setPlaying(ui, true);
    for (let client = FIRST_CLIENT; client < FIRST_CLIENT + MULTIPLAYER_CLIENTS; client++) {
        const view = clientViewId(client);
        await ui.waitForVisible(dockPanel(view), `the Client ${client} panel`, MULTIPLAYER_CONNECT_TIMEOUT_MS);
        await waitForViewportDrawing(ui, host, view, false, `the Client ${client} panel draws its client's game`, MULTIPLAYER_CONNECT_TIMEOUT_MS);
    }
    await runFromMenu(ui, "window", COMMANDS.showNetwork);
    await ui.waitForAttribute(dockTab("network"), ARIA_SELECTED, TRUE_TEXT, "the Network tab");
    await ui.waitForCount(CONNECTED_CLIENT_LINES, MULTIPLAYER_CLIENTS, "connected clients in the Network panel", MULTIPLAYER_CONNECT_TIMEOUT_MS);
    note(await ui.text(SERVER_SESSION_LINE) ?? "the Network panel shows no server line");
    await setPlaying(ui, false);
    await ui.waitForNone(dockPanel(clientViewId(FIRST_CLIENT)), "the client panels after Stop");
    await ui.waitForCount(CONNECTED_CLIENT_LINES, NO_MULTIPLAYER_CLIENTS, "client lines in the Network panel after Stop");
}

const multiplayerPlayFlow: SmokeFlow = {
    name: "multiplayerPlay",
    budgetMs: MULTIPLAYER_BUDGET_MS,
    async run({ui, host, note}) {
        if (!((await ui.text(EDITOR_TITLE)) ?? "").includes(MULTIPLAYER_PROJECT_NAME)) {
            note(`only the ${MULTIPLAYER_PROJECT_NAME} project is checked for multiplayer Play`);
            return;
        }
        await setPlayClients(ui, MULTIPLAYER_CLIENTS);
        try {
            await multiplayerPlaySteps(ui, host, note);
        } finally {
            await setPlaying(ui, false);
            await setPlayClients(ui, NO_MULTIPLAYER_CLIENTS);
        }
    },
};

const buildWindowFlow: SmokeFlow = {
    name: "buildWindow",
    budgetMs: BUILD_BUDGET_MS,
    async run({ui}) {
        const build = modal("build");
        const rows = `${build} ${hookSelector(BUILD_TARGET_HOOK)}`;
        await runFromMenu(ui, "file", COMMANDS.build);
        await ui.waitForVisible(build, "the Build window");
        await ui.waitFor("the Build window to list targets", async () => await ui.visibleCount(rows) > 0);
        const targets = await ui.read<string[]>(`[...document.querySelectorAll(${JSON.stringify(rows)})].map(row => row.getAttribute(${JSON.stringify(BUILD_TARGET_HOOK)}))`);
        const target = targets.includes(PREFERRED_BUILD_TARGET) ? PREFERRED_BUILD_TARGET : targets[0];
        const row = `${build} ${hookSelector(BUILD_TARGET_HOOK, target)}`;
        await ui.click(`${row} ${hookSelector(BUILD_ACTION_HOOK, "build")}`, `Build for ${target}`);
        let state: string | null = null;
        await ui.waitFor(`the ${target} build to finish`, async () => {
            state = await ui.attribute(row, BUILD_TARGET_STATE_HOOK);
            return state === "ok" || state === "failing";
        }, BUILD_TIMEOUT_MS);
        if (state !== "ok") ui.fail(`the ${target} build failed: ${(await ui.text(row)) ?? ""}`);
        await ui.click(`${build} ${hookSelector(BUILD_ACTION_HOOK, "close")}`, "the Build window's Close button");
        await ui.waitForNone(build, "the Build window");
    },
};

function spriteAnimationText(clips: readonly object[]): string {
    return JSON.stringify({
        format: SPRITE_ANIMATION_FILE_FORMAT,
        version: SPRITE_ANIMATION_FILE_VERSION,
        source: {sheet: ANIMATION_SHEET_FILE, frameWidth: ANIMATION_FRAME_SIZE_PX, frameHeight: ANIMATION_FRAME_SIZE_PX},
        clips,
    });
}

function lastIndexMatching(texts: readonly string[], text: string): number {
    return texts.findLastIndex(entry => entry.includes(text));
}

async function waitForSettledReload(ui: SmokeUi, consoleEntries: string): Promise<void> {
    let lastStart = NOT_FOUND;
    let quietSinceMs = 0;
    await ui.waitFor("the game code to reload with the animation systems the new scene brings, and no further reload to start", async () => {
        const texts = await ui.texts(consoleEntries);
        const start = lastIndexMatching(texts, RELOADING_GAME_CODE_TEXT);
        const nowMs = await ui.read<number>(PAGE_CLOCK_SCRIPT);
        if (start === NOT_FOUND || lastIndexMatching(texts, RELOADED_GAME_CODE_TEXT) < start) return false;
        if (start !== lastStart) {
            lastStart = start;
            quietSinceMs = nowMs;
            return false;
        }
        return nowMs - quietSinceMs >= RELOAD_QUIET_MS;
    }, GAME_RELOAD_TIMEOUT_MS);
}

function inspectorClipRow(name: string): string {
    return `${INSPECTOR_PANEL} ${hookSelector(ANIMATION_CLIP_HOOK, name)}`;
}

function chooseClipScript(name: string): string {
    return `(() => {
        const select = document.querySelector(${JSON.stringify(SPRITE_ANIMATOR_CLIP_CHOICE)});
        if (select === null) return false;
        select.value = ${JSON.stringify(name)};
        select.dispatchEvent(new Event("change", {bubbles: true}));
        return true;
    })()`;
}

function sameValues(seen: readonly string[], expected: readonly string[]): boolean {
    return seen.length === expected.length && seen.every((value, index) => value === expected[index]);
}

async function waitForClipChoices(ui: SmokeUi, expected: readonly string[], description: string): Promise<void> {
    let seen: string[] = [];
    await ui.waitFor(`${description} to list ${JSON.stringify(expected)}`, async () => sameValues(seen = await ui.read<string[]>(CLIP_CHOICE_VALUES_SCRIPT), expected)).catch(error => {
        throw new SmokeFailure(`${error instanceof Error ? error.message : String(error)}; saw ${JSON.stringify(seen)}`);
    });
}

async function waitForClipChoice(ui: SmokeUi, expected: string, description: string): Promise<void> {
    let seen: string | null = null;
    await ui.waitFor(`${description} to show ${JSON.stringify(expected)}`, async () => (seen = await ui.read<string | null>(CLIP_CHOICE_VALUE_SCRIPT)) === expected).catch(error => {
        throw new SmokeFailure(`${error instanceof Error ? error.message : String(error)}; saw ${JSON.stringify(seen)}`);
    });
}

async function togglePlayback(ui: SmokeUi): Promise<void> {
    const before = await ui.attribute(INSPECTOR_PLAYBACK, ANIMATION_PLAYBACK_HOOK);
    ui.expect(before === PLAYING_STATE || before === PAUSED_STATE, `the playback button says ${String(before)}`);
    const after = before === PLAYING_STATE ? PAUSED_STATE : PLAYING_STATE;
    await ui.click(INSPECTOR_PLAYBACK, "the animation preview's playback button");
    await ui.waitForAttribute(INSPECTOR_PLAYBACK, ANIMATION_PLAYBACK_HOOK, after, "the animation preview's playback button");
}

async function previewAnimationFiles(ui: SmokeUi): Promise<void> {
    await showDockTab(ui, "project");
    await ui.click(projectItem(SPRITE_ANIMATION_FILE), SPRITE_ANIMATION_FILE);
    await ui.waitForVisible(INSPECTOR_SPRITE_STAGE, "the sprite animation preview in the inspector");
    await ui.waitForVisible(inspectorClipRow(LOOPING_CLIP), `the ${LOOPING_CLIP} clip row`);
    await ui.waitForVisible(inspectorClipRow(ONCE_CLIP), `the ${ONCE_CLIP} clip row`);
    await ui.waitForAttribute(inspectorClipRow(LOOPING_CLIP), ARIA_SELECTED, TRUE_TEXT, `the first clip row, ${LOOPING_CLIP},`);
    const size = await ui.read<{width: number, height: number} | null>(SPRITE_STAGE_SIZE_SCRIPT);
    ui.expect(size !== null && size.width === ANIMATION_FRAME_SIZE_PX && size.height === ANIMATION_FRAME_SIZE_PX, `the sprite preview canvas is ${JSON.stringify(size)}, not one ${ANIMATION_FRAME_SIZE_PX}x${ANIMATION_FRAME_SIZE_PX} frame`);
    await ui.click(inspectorClipRow(ONCE_CLIP), `the ${ONCE_CLIP} clip row`);
    await ui.waitForAttribute(inspectorClipRow(ONCE_CLIP), ARIA_SELECTED, TRUE_TEXT, `the clicked ${ONCE_CLIP} clip row`);
    await ui.waitForAttribute(inspectorClipRow(LOOPING_CLIP), ARIA_SELECTED, FALSE_TEXT, `the ${LOOPING_CLIP} clip row after choosing ${ONCE_CLIP}`);
    await togglePlayback(ui);
    await togglePlayback(ui);
    await ui.click(projectItem(TEXT_ANIMATION_FILE), TEXT_ANIMATION_FILE);
    await ui.waitForVisible(INSPECTOR_TEXT_STAGE, "the text animation preview in the inspector");
    await ui.waitForVisible(inspectorClipRow(FIRST_TEXT_CLIP), `the ${FIRST_TEXT_CLIP} clip row`);
    await ui.waitForVisible(inspectorClipRow(SECOND_TEXT_CLIP), `the ${SECOND_TEXT_CLIP} clip row`);
    const firstFrame = TEXT_ANIMATION_FRAMES[0].join(TEXT_ROW_SEPARATOR).trim();
    await ui.waitFor(`the text preview to show the first frame ${JSON.stringify(firstFrame)}`, async () => await ui.text(INSPECTOR_TEXT_STAGE) === firstFrame);
}

async function closeSceneTabDiscarding(ui: SmokeUi, key: string, tabsAfter: number): Promise<void> {
    await ui.click(`${sceneTab(key)} ${hookSelector(SCENE_TAB_CLOSE_HOOK)}`, `the ${key} tab's close button`);
    await ui.waitFor(`the ${key} tab to close or ask to save`, async () => await ui.visibleCount(SCENE_TABS) === tabsAfter || await ui.isVisible(DISCARD_CHANGES_BUTTON));
    if (await ui.isVisible(DISCARD_CHANGES_BUTTON)) await ui.click(DISCARD_CHANGES_BUTTON, DISCARD_CHANGES_TITLE);
    await ui.waitForCount(SCENE_TABS, tabsAfter, "scene tabs after closing the animated scene");
}

async function chooseAnimatorClip(ui: SmokeUi, host: SmokeHost, folder: string): Promise<void> {
    const tabsBefore = await ui.visibleCount(SCENE_TABS);
    const firstKey = await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK);
    await showDockTab(ui, "project");
    await ui.rightClick(projectItem(ANIMATED_SCENE_FILE), ANIMATED_SCENE_FILE);
    await ui.click(popupCommand(COMMANDS.openAsset), "Open in the scene's context menu");
    await ui.waitForCount(SCENE_TABS, tabsBefore + 1, "scene tabs after opening the animated scene");
    await ui.waitFor("the animated scene's tab to be active", async () => await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK) !== firstKey);
    const sceneKey = await ui.attribute(ACTIVE_SCENE_TAB, SCENE_TAB_HOOK);
    if (sceneKey === null) ui.fail("no scene tab is active after opening the animated scene");
    await ui.waitForCount(ENTITY_ROWS, 1, "entity rows of the animated scene");
    await ui.click(ENTITY_ROWS, ANIMATED_ENTITY_NAME);
    await ui.waitFor(`${ANIMATED_ENTITY_NAME} to be selected`, async () => (await ui.texts(SELECTED_ENTITY_ROWS)).includes(ANIMATED_ENTITY_NAME));
    await ui.waitForVisible(SPRITE_ANIMATOR_CLIP_CHOICE, "the SpriteAnimator clip dropdown");
    await waitForClipChoices(ui, [FIRST_CLIP_VALUE, LOOPING_CLIP, ONCE_CLIP], "the SpriteAnimator clip dropdown");
    await waitForClipChoice(ui, FIRST_CLIP_VALUE, "the SpriteAnimator clip dropdown");
    ui.expect(await ui.read<boolean>(chooseClipScript(ONCE_CLIP)), "the SpriteAnimator clip dropdown went away before a clip was chosen");
    await waitForClipChoice(ui, ONCE_CLIP, "the SpriteAnimator clip dropdown after choosing a clip");
    await waitForMenuCommandEnabled(ui, "edit", COMMANDS.undo, "Undo after choosing a clip");
    await runFromMenu(ui, "edit", COMMANDS.undo);
    await waitForMenuCommandEnabled(ui, "edit", COMMANDS.redo, "Redo after undoing the clip choice");
    await waitForClipChoice(ui, FIRST_CLIP_VALUE, "the SpriteAnimator clip dropdown after Undo");
    await runFromMenu(ui, "edit", COMMANDS.redo);
    await waitForMenuCommandEnabled(ui, "edit", COMMANDS.undo, "Undo after redoing the clip choice");
    await waitForClipChoice(ui, ONCE_CLIP, "the SpriteAnimator clip dropdown after Redo");
    await host.writeFile(join(folder, SPRITE_ANIMATION_FILE), spriteAnimationText([...SPRITE_ANIMATION_CLIPS, ADDED_SPRITE_ANIMATION_CLIP]));
    await waitForClipChoices(ui, [FIRST_CLIP_VALUE, LOOPING_CLIP, ONCE_CLIP, ADDED_CLIP], "the SpriteAnimator clip dropdown after the file gained a clip");
    await waitForClipChoice(ui, ONCE_CLIP, "the SpriteAnimator clip dropdown after the file gained a clip");
    await closeSceneTabDiscarding(ui, sceneKey, tabsBefore);
}

function settingsResource(typeName: string): string {
    return `${dockPanel("settings")} ${hookSelector(SETTINGS_RESOURCE_HOOK, typeName)}`;
}

function settingsAction(action: SettingsAction): string {
    return `${dockPanel("settings")} ${hookSelector(SETTINGS_ACTION_HOOK, action)}`;
}

async function addSettingsResource(ui: SmokeUi, candidates: readonly string[]): Promise<string> {
    await ui.click(settingsAction("add"), "the Settings panel's Add Resource button");
    await ui.waitForVisible(CHOICE_POPUP, "the resource chooser");
    await ui.waitFor("the resource chooser to list resources", async () => await ui.visibleCount(RESOURCE_CHOICES) > 0);
    const offered = await ui.read<string[]>(RESOURCE_CHOICE_VALUES_SCRIPT);
    const typeName = candidates.find(candidate => offered.includes(candidate));
    if (typeName === undefined) throw new SmokeFailure(`the resource chooser offers none of ${candidates.join(", ")}; it offers ${offered.join(", ")}`);
    await ui.click(`${CHOICE_POPUP} ${hookSelector(CHOICE_VALUE_HOOK, typeName)}`, `${typeName} in the resource chooser`);
    await ui.waitForVisible(settingsResource(typeName), `the added ${typeName} resource`);
    return typeName;
}

async function savedSceneResourceNames(host: SmokeHost, path: string): Promise<readonly string[]> {
    try {
        const document = JSON.parse(await host.readTextFile(path)) as {readonly resources?: object};
        return Object.keys(document.resources ?? {});
    } catch {
        return [];
    }
}

function projectFlows(): SmokeFlow[] {
    let project: SmokeProject | undefined;
    const created = (): SmokeProject => {
        if (project === undefined) throw new Error("no smoke project was created");
        return project;
    };
    const closeProject = async (ui: SmokeUi): Promise<void> => {
        await runFromMenu(ui, "file", COMMANDS.closeProject);
        await waitForPageState(ui, START_STATE, PROJECT_OPEN_TIMEOUT_MS);
    };
    const waitForProject = async (ui: SmokeUi, name: string): Promise<void> => {
        await waitForPageState(ui, READY_STATE, PROJECT_OPEN_TIMEOUT_MS);
        await ui.waitFor(`the editor title to name ${name}`, async () => (await ui.text(EDITOR_TITLE) ?? "").includes(name));
    };
    const newProject: SmokeFlow = {
        name: "newProject",
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const folder = await host.createTempFolder();
            await closeProject(ui);
            host.answerFolderPick(folder);
            await ui.click(OPEN_PROJECT_BUTTON, "the start screen's Open project button");
            await ui.click(CREATE_PROJECT_BUTTON, "Create project here");
            await answerTextPrompt(ui, SMOKE_PROJECT_NAME);
            await waitForProject(ui, SMOKE_PROJECT_NAME);
            ui.expect(await host.fileExists(join(folder, PROJECT_MANIFEST_FILE)), `${PROJECT_MANIFEST_FILE} was not written to ${folder}`);
            project = {folder, name: SMOKE_PROJECT_NAME};
        },
    };
    const createMenu: SmokeFlow = {
        name: "createMenu",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host, note}) {
            const {folder} = created();
            await showDockTab(ui, "project");
            for (const asset of CREATED_ASSETS) {
                await runFromMenu(ui, "assets", asset.command, [CREATE_SUBMENU]);
                await answerTextPrompt(ui, asset.name);
                await ui.waitForVisible(projectItem(asset.path), `${asset.path} in the Project panel`);
                ui.expect(await host.fileExists(join(folder, asset.path)), `${asset.path} was not written to disk`);
            }
            await openMenu(ui, "assets");
            await ui.click(popupSubmenu(CREATE_SUBMENU), "the create submenu");
            const dataAssetSubmenu = popupSubmenu(DATA_ASSET_SUBMENU);
            await ui.waitForVisible(dataAssetSubmenu, "the data asset submenu");
            if (await ui.attribute(dataAssetSubmenu, DISABLED_ATTRIBUTE) !== null) {
                note("the new project's code registers no resource type, so Create > Data Asset was not offered");
                await closeMenus(ui);
            } else {
                await ui.click(dataAssetSubmenu, "the data asset submenu");
                await ui.click(popupCommand(COMMANDS.createDataAsset), "the first data asset type");
                await ui.waitForNone(POPUP, "the popup menu");
                await answerTextPrompt(ui, CREATED_DATA_ASSET_NAME);
                const opened = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, CREATED_DATA_ASSET_PATH)}`;
                await ui.waitForAttribute(dockTab("assets"), ARIA_SELECTED, TRUE_TEXT, "the data assets tab showing the new asset");
                await ui.waitForAttribute(opened, ARIA_SELECTED, TRUE_TEXT, `${CREATED_DATA_ASSET_PATH} in the Data Assets panel`);
                ui.expect(await host.fileExists(join(folder, CREATED_DATA_ASSET_PATH)), `${CREATED_DATA_ASSET_PATH} was not written to disk`);
                await showDockTab(ui, "project");
                await ui.waitForVisible(projectItem(CREATED_DATA_ASSET_PATH), `${CREATED_DATA_ASSET_PATH} in the Project panel`);
            }
            const scripts = `${dockPanel("project")} ${hookSelector(PROJECT_ITEM_HOOK)}[${PROJECT_ITEM_HOOK}$="${SCRIPT_EXTENSION}"]`;
            const scriptsBefore = await ui.visibleCount(scripts);
            await runFromMenu(ui, "assets", COMMANDS.createScript, [CREATE_SUBMENU]);
            await answerTextPrompt(ui, CREATED_SCRIPT_NAME);
            await ui.waitForCount(scripts, scriptsBefore + 1, "scripts in the Project panel");
        },
    };
    const consoleStacks: SmokeFlow = {
        name: "consoleStacks",
        requires: [newProject.name],
        async run({ui, host}) {
            const {folder} = created();
            const errors = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK, "error")}`;
            const expander = `${errors} ${hookSelector(CONSOLE_EXPANDER_HOOK)}`;
            const stack = `${errors} ${hookSelector(CONSOLE_STACK_HOOK)}`;
            await showDockTab(ui, "console");
            await ui.click(`${dockPanel("console")} ${hookSelector(CONSOLE_ACTION_HOOK, "clear")}`, "the console's Clear button");
            await ui.waitForCount(errors, 0, "console errors after Clear");
            await host.writeFile(join(folder, BROKEN_PREFAB_FILE), BROKEN_PREFAB_TEXT);
            await showDockTab(ui, "project");
            await ui.waitForVisible(projectItem(BROKEN_PREFAB_FILE), `${BROKEN_PREFAB_FILE} in the Project panel`);
            await ui.rightClick(projectItem(BROKEN_PREFAB_FILE), BROKEN_PREFAB_FILE);
            await ui.click(popupCommand(COMMANDS.openAsset), "Open in the file's context menu");
            await showDockTab(ui, "console");
            await ui.waitForCount(errors, 1, "console errors from opening the broken prefab");
            ui.expect(((await ui.text(errors)) ?? "").includes(FAILED_LOAD_TEXT), `the console error does not report the failed load: ${(await ui.text(errors)) ?? ""}`);
            await ui.waitForVisible(expander, "the error's stack expander");
            await ui.waitForNone(stack, "an expanded stack trace");
            await ui.click(expander, "the error's stack expander");
            await ui.waitForAttribute(expander, ARIA_EXPANDED, TRUE_TEXT, "the stack expander");
            await ui.waitFor("the stack trace to show frames", async () => STACK_FRAME.test((await ui.text(stack)) ?? ""));
            await ui.click(expander, "the error's stack expander");
            await ui.waitForNone(stack, "the collapsed stack trace");
        },
    };
    const animationAssets: SmokeFlow = {
        name: "animationAssets",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder} = created();
            const entries = `${dockPanel("console")} ${hookSelector(CONSOLE_ENTRY_HOOK)}`;
            await showDockTab(ui, "console");
            await ui.click(`${dockPanel("console")} ${hookSelector(CONSOLE_ACTION_HOOK, "clear")}`, "the console's Clear button");
            await ui.waitForCount(entries, 0, "console entries after Clear");
            await host.writeFile(join(folder, ANIMATION_SHEET_FILE), ANIMATION_SHEET_TEXT);
            await host.writeFile(join(folder, SPRITE_ANIMATION_FILE), spriteAnimationText(SPRITE_ANIMATION_CLIPS));
            await host.writeFile(join(folder, TEXT_ANIMATION_FILE), TEXT_ANIMATION_TEXT);
            await host.writeFile(join(folder, ANIMATED_SCENE_FILE), ANIMATED_SCENE_TEXT);
            await waitForSettledReload(ui, entries);
            await showDockTab(ui, "project");
            for (const file of [SPRITE_ANIMATION_FILE, TEXT_ANIMATION_FILE, ANIMATED_SCENE_FILE]) await ui.waitForVisible(projectItem(file), `${file} in the Project panel`);
            await previewAnimationFiles(ui);
            await chooseAnimatorClip(ui, host, folder);
        },
    };
    const asepriteImport: SmokeFlow = {
        name: "asepriteImport",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder} = created();
            await host.writeFile(join(folder, ASEPRITE_SHEET_FILE), ANIMATION_SHEET_TEXT);
            await host.writeFile(join(folder, ASEPRITE_JSON_FILE), ASEPRITE_JSON_TEXT);
            await showDockTab(ui, "project");
            await ui.waitForVisible(projectItem(ASEPRITE_JSON_FILE), `${ASEPRITE_JSON_FILE} in the Project panel`);
            await ui.rightClick(projectItem(ASEPRITE_JSON_FILE), ASEPRITE_JSON_FILE);
            await ui.click(popupCommand(COMMANDS.importAseprite), "Import Aseprite Animation in the JSON's context menu");
            await ui.waitForNone(POPUP, "the popup menu");
            await ui.waitForAttribute(projectItem(ASEPRITE_ANIMATION_FILE), ARIA_SELECTED, TRUE_TEXT, `the imported ${ASEPRITE_ANIMATION_FILE} in the Project panel`);
            ui.expect(await host.fileExists(join(folder, ASEPRITE_ANIMATION_FILE)), `${ASEPRITE_ANIMATION_FILE} was not written to ${folder}`);
            await ui.waitForVisible(INSPECTOR_SPRITE_STAGE, "the imported animation's preview in the inspector");
            await ui.waitForVisible(inspectorClipRow(ASEPRITE_CLIP), `the imported ${ASEPRITE_CLIP} clip row`);
        },
    };
    const settingsResources: SmokeFlow = {
        name: "settingsResources",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder, name} = created();
            await showDockTab(ui, "settings");
            const kept = await addSettingsResource(ui, ADDABLE_RESOURCE_CANDIDATES);
            const removed = await addSettingsResource(ui, ADDABLE_RESOURCE_CANDIDATES.filter(candidate => candidate !== kept));
            const field = `${settingsResource(kept)} ${ENABLED_NUMBER_FIELD}`;
            const valueScript = `document.querySelector(${JSON.stringify(field)})?.value ?? null`;
            const fieldValue = (): Promise<string | null> => ui.read<string | null>(valueScript);
            const added = await fieldValue();
            await ui.click(field, `the first number field of ${kept}`);
            await ui.waitForFocus(field, `the first number field of ${kept}`);
            await ui.press(STEP_UP_CHORD);
            await ui.waitFor(`the ${kept} field to step up`, async () => await fieldValue() !== added);
            const stepped = await fieldValue();
            await runFromMenu(ui, "edit", COMMANDS.undo);
            await ui.waitFor(`Undo to restore the ${kept} field`, async () => await fieldValue() === added);
            await runFromMenu(ui, "edit", COMMANDS.redo);
            await ui.waitFor(`Redo to step the ${kept} field again`, async () => await fieldValue() === stepped);
            await ui.click(`${settingsResource(removed)} ${hookSelector(SETTINGS_ACTION_HOOK, "remove" satisfies SettingsAction)}`, `the Remove button of ${removed}`);
            await ui.waitForNone(settingsResource(removed), `the removed ${removed} resource`);
            await runFromMenu(ui, "file", COMMANDS.save);
            const scenePath = join(folder, STARTER_SCENE_FILE);
            await ui.waitFor(`${STARTER_SCENE_FILE} to save ${kept} without ${removed}`, async () => {
                const saved = await savedSceneResourceNames(host, scenePath);
                return saved.includes(kept) && !saved.includes(removed);
            });
            await closeProject(ui);
            await ui.waitForVisible(RECENT_PROJECTS, "the recent projects list");
            await ui.click(RECENT_PROJECTS, "the most recent project");
            await waitForProject(ui, name);
            await showDockTab(ui, "settings");
            await ui.waitFor(`the reopened ${kept} field to show the saved value ${String(stepped)}`, async () => await fieldValue() === stepped);
            ui.expect(await ui.visibleCount(settingsResource(removed)) === 0, `${removed} is back after reopening the project`);
        },
    };
    const configAssets: SmokeFlow = {
        name: "configAssets",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder} = created();
            await showDockTab(ui, "project");
            await runFromMenu(ui, "assets", COMMANDS.createConfigAsset, [CREATE_SUBMENU]);
            await answerChainedTextPrompt(ui, CONFIG_ASSET_TYPE, CONFIG_PATH_PROMPT_TITLE);
            await answerTextPrompt(ui, CONFIG_ASSET_PATH);
            await ui.waitForAttribute(dockTab("assets"), ARIA_SELECTED, TRUE_TEXT, "the data assets tab showing the new config asset");
            await ui.waitForAttribute(`${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, CONFIG_ASSET_PATH)}`, ARIA_SELECTED, TRUE_TEXT, `${CONFIG_ASSET_PATH} in the Data Assets panel`);
            const binding = JSON.stringify({type: CONFIG_ASSET_TYPE, path: CONFIG_ASSET_PATH});
            const manifest = JSON.parse(await host.readTextFile(join(folder, PROJECT_MANIFEST_FILE))) as {readonly resources?: readonly object[]};
            ui.expect((manifest.resources ?? []).some(each => JSON.stringify(each) === binding), `${PROJECT_MANIFEST_FILE} does not bind ${binding}`);
            await ui.click(schemaAction("addKey", "schema"), "the schema's Add Key button");
            await answerSchemaKeyPrompt(ui, CONFIG_ASSET_KEY);
            await ui.waitForVisible(`${dockPanel("assets")} ${hookSelector(SCHEMA_KEY_HOOK, `schema.${CONFIG_ASSET_KEY}`)}`, `the ${CONFIG_ASSET_KEY} row in the Schema section`);
            const asset = JSON.parse(await host.readTextFile(join(folder, CONFIG_ASSET_PATH))) as {readonly schema?: object, readonly fields?: object};
            ui.expect(JSON.stringify([asset.schema, asset.fields]) === JSON.stringify([{[CONFIG_ASSET_KEY]: "number"}, {[CONFIG_ASSET_KEY]: 0}]), `${CONFIG_ASSET_PATH} holds ${JSON.stringify(asset)}`);
            await ui.waitFor(`${GENERATED_CONFIG_FILE} to declare ${CONFIG_ASSET_TYPE}.${CONFIG_ASSET_KEY}`, () => fileHolds(host, join(folder, GENERATED_CONFIG_FILE), GENERATED_CONFIG_DECLARATIONS), PROJECT_OPEN_TIMEOUT_MS);
            const valueField = `${dockPanel("assets")} ${hookSelector(DATA_ASSET_FIELDS_HOOK, CONFIG_ASSET_PATH)} ${ENABLED_NUMBER_FIELD}`;
            await ui.waitForVisible(valueField, `the ${CONFIG_ASSET_TYPE}.${CONFIG_ASSET_KEY} value field once the rebuilt game registers ${CONFIG_ASSET_TYPE}`, PROJECT_OPEN_TIMEOUT_MS);
        },
    };
    const configKeyDiagnostics: SmokeFlow = {
        name: "configKeyDiagnostics",
        requires: [configAssets.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder} = created();
            const statusText = (): Promise<string> => ui.read<string>(STATUS_TEXT_SCRIPT);
            await host.writeFile(join(folder, CONFIG_RULES_FILE), CONFIG_RULES_SCRIPT);
            await showDockTab(ui, "assets");
            await ui.click(`${dockPanel("assets")} ${hookSelector(DATA_ASSET_HOOK, CONFIG_ASSET_PATH)}`, `${CONFIG_ASSET_PATH} in the Data Assets panel`);
            await ui.read<boolean>(RECORD_STATUS_SCRIPT);
            await ui.click(schemaAction("removeKey", `schema.${CONFIG_ASSET_KEY}`), `the Remove button of schema.${CONFIG_ASSET_KEY}`);
            await ui.waitForNone(schemaAction("removeKey", `schema.${CONFIG_ASSET_KEY}`), `the removed ${CONFIG_ASSET_KEY} row`);
            const noticed = async (): Promise<boolean> => (await ui.read<string[]>(RECORDED_STATUS_SCRIPT)).some(text => text.startsWith(TYPE_ERRORS_STATUS_PREFIX) && text.includes(REMOVED_KEY_DIAGNOSTIC));
            await ui.waitFor(`the type errors notice naming ${REMOVED_KEY_DIAGNOSTIC}`, noticed, PROJECT_OPEN_TIMEOUT_MS);
            await showDockTab(ui, "console");
            await ui.waitFor(`a console error ${REMOVED_KEY_DIAGNOSTIC}`, async () => (await ui.texts(CONSOLE_ERRORS)).some(text => text.includes(REMOVED_KEY_DIAGNOSTIC)), PROJECT_OPEN_TIMEOUT_MS);
            await runFromMenu(ui, "edit", COMMANDS.undo);
            await ui.waitFor("the type errors notice to clear after Undo restores the key", async () => !(await statusText()).startsWith(TYPE_ERRORS_STATUS_PREFIX), PROJECT_OPEN_TIMEOUT_MS);
        },
    };
    const openProject: SmokeFlow = {
        name: "openProject",
        requires: [newProject.name],
        budgetMs: PROJECT_BUDGET_MS,
        async run({ui, host}) {
            const {folder, name} = created();
            await closeProject(ui);
            await ui.waitForVisible(RECENT_PROJECTS, "the recent projects list");
            const recent = await ui.attribute(RECENT_PROJECTS, RECENT_PROJECT_HOOK);
            ui.expect(recent !== null && samePath(recent, folder), `the most recent project is ${String(recent)}, not ${folder}`);
            await ui.click(RECENT_PROJECTS, "the most recent project");
            await waitForProject(ui, name);
            await closeProject(ui);
            host.answerFolderPick(folder);
            await ui.click(OPEN_PROJECT_BUTTON, "the start screen's Open project button");
            await waitForProject(ui, name);
        },
    };
    return [newProject, createMenu, consoleStacks, animationAssets, asepriteImport, settingsResources, configAssets, configKeyDiagnostics, openProject];
}

export function editorSmokeFlows(): SmokeFlow[] {
    return [
        menusFlow,
        commandPaletteFlow,
        dockingFlow,
        floatingWindowFlow,
        floatingViewportsFlow,
        multipleSceneViewsFlow,
        sceneOverlayFramesFlow,
        pivotCenterFlow,
        snapFlow,
        entityTemplatesFlow,
        spritePatternFlow,
        inspectorSystemsFlow,
        tweenPreviewFlow,
        curveEditorFlow,
        localGlobalFlow,
        undoHistoryFlow,
        sceneTabsFlow,
        consoleFlow,
        audioFlow,
        dataAssetsFlow,
        inputMapGamepadFlow,
        multiplayerPlayFlow,
        buildWindowFlow,
        ...projectFlows(),
    ];
}

export async function recoverEditor(ui: SmokeUi): Promise<void> {
    for (let press = 0; press < RECOVERY_ESCAPES; press++) await ui.press(ESCAPE_CHORD);
}
