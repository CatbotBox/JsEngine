import {DEFAULT_SPLASH_DURATION_MS, SPLASH_DURATION_LIMITS_MS} from "../../engine/project/projectSplash";
import {PIXEL_SCALE_LIMITS} from "../../engine/project/projectTargets";
import type {ProjectTarget} from "../../engine/project/projectTargets";
import {MAX_PLAY_CLIENTS, NO_PLAY_CLIENTS} from "../project/editorSettings";
import type {ChoiceOption} from "./editorPrompts";
import type {NetworkPlayField} from "./networkPlayDraft";
import type {SplashMode} from "./projectManifestEdits";

export type ProjectSettingsTabName = "manifest" | "inputMap" | "render" | "network";

export type ProjectSettingsCloseChoice = "save" | "discard";

export const PROJECT_SETTINGS_TITLE = "Project Settings";
export const PROJECT_SETTINGS_TAB_LABELS: Readonly<Record<ProjectSettingsTabName, string>> = {manifest: "Manifest", inputMap: "Input Map", render: "Render", network: "Network"};
export const PROJECT_SETTINGS_TABS: readonly ProjectSettingsTabName[] = ["manifest", "inputMap", "render", "network"];
export const TARGET_LABELS: Readonly<Record<ProjectTarget, string>> = {web: "Web", window: "Window", terminal: "Terminal"};
export const TARGET_BACKEND_HINTS: Readonly<Record<ProjectTarget, string>> = {
    web: "The backend the web page starts with when its URL has no ?backend=.",
    window: "The backend jsengine run and jsengine package open the desktop window with.",
    terminal: "The terminal draws cells.",
};
export const PIXEL_SCALE_HINT = `Device pixels per framebuffer pixel (${PIXEL_SCALE_LIMITS.min} to ${PIXEL_SCALE_LIMITS.max}); empty follows the screen's pixel ratio. ?scale= still overrides it.`;
export const PIXEL_SCALE_PLACEHOLDER = "screen's pixel ratio";
export const PASS_SETTINGS_NOTE = "Per-backend render settings (PixelRenderSettings, MeshPixelPassSettings, CellRenderSettings, ...) are resources in the scene's resources block; edit them in the Settings view.";
export const UNDECLARED_TARGET_TEXT = "Not a target of this project; tick it under Targets on the Manifest tab.";
export const SETTINGS_LOADING_TEXT = "Loading…";
export const BROKEN_MANIFEST_TEXT = "Fix jsengine.project.json by hand (Project panel, Open in Editor), then reopen Project Settings.";
export const NO_START_SCENE_LABEL = "(none: the game starts empty)";
export const MISSING_SUFFIX = " (missing)";
export const UNSUPPORTED_SUFFIX = " (not supported)";
export const GENERATED_ENTRY_LABEL = "Generated bootstrap (jsengine generate writes it)";
export const OWN_ENTRY_LABEL = "Own module";
export const OWN_ENTRY_PLACEHOLDER = "src/main.ts";
export const ENTRY_HINT = "Editor play and every build start from the entry. An own module exports startProject and may import the generated lists.";
export const TARGETS_HINT = "Leaving every target ticked with no render settings keeps \"targets\" out of the manifest (every target).";
export const TYPE_NAME_PLACEHOLDER = "Type name";
export const SYSTEM_NAME_PLACEHOLDER = "System class name";
export const SCHEMAS_HINT = "Component and resource types the generated schema list leaves out.";
export const SYSTEMS_INCLUDE_HINT = "Engine system classes no component brings, such as MotionSystem, that the generated system list adds.";
export const SYSTEMS_EXCLUDE_HINT = "System classes the generated system lists leave out.";
export const KEEP_HINT = "Types only named at runtime (a prefab from a computed path, a lookup by name), kept when stripping a build.";
export const SPLASH_HEADING = "Splash screen";
export const SPLASH_MODE_LABELS: Readonly<Record<SplashMode, string>> = {off: "Off", credit: "JsEngine credit", custom: "Custom"};
export const SPLASH_MODE_HINTS: Readonly<Record<SplashMode, string>> = {
    off: "The game starts its start scene at once.",
    credit: "The engine logo and \"Made with JsEngine\" show before the start scene. Editor play and servers skip it.",
    custom: "Your image and/or text show before the start scene; with neither, the JsEngine credit shows. Editor play and servers skip it.",
};
export const NO_SPLASH_IMAGE_LABEL = "(none)";
export const SPLASH_TEXT_PLACEHOLDER = "No text";
export const SPLASH_DURATION_PLACEHOLDER = String(DEFAULT_SPLASH_DURATION_MS);
export const SPLASH_DURATION_HINT = `Milliseconds from ${SPLASH_DURATION_LIMITS_MS.min} to ${SPLASH_DURATION_LIMITS_MS.max}; empty shows it for ${DEFAULT_SPLASH_DURATION_MS}.`;
export const SPLASH_SKIPPABLE_LABEL = "A key, click, tap or pad button ends it early";
export const INPUT_MAP_UNBOUND_TEXT = "This project binds no InputMap resource, so its code cannot resolve input actions.";
export const MANIFEST_DIRTY_REASON = "Save or revert the manifest first";
export const NO_ACTIONS_TEXT = "No actions yet. Add one, then give it keys, chords, mouse buttons or pad buttons and sticks.";
export const UNSAVED_TEXT = "Unsaved changes";
export const INVALID_TEXT = "Fix the problems shown in red to save";
export const SAVING_TEXT = "Saving…";
export const CHANGED_ON_DISK_TEXT = "Changed on disk since you started editing: Save overwrites it, Revert loads the new version.";
export const CLOSE_PROMPT = "The project settings have unsaved changes.";
export const PROJECT_SETTINGS_CLOSE_CHOICES: readonly ChoiceOption<ProjectSettingsCloseChoice>[] = [{label: "Save", value: "save", primary: true}, {label: "Discard", value: "discard"}];
export const ADD_ACTION_TEXT = "Add Action";
export const ADD_BINDING_TEXT = "Add binding…";
export const BIND_BY_PRESSING_TEXT = "Press to bind";
export const BIND_BY_PRESSING_PROMPT = "Press a key or pad button…";
export const BIND_BY_PRESSING_HINT = "Takes the next key, combination such as Ctrl+S, pad button or pushed stick. Click it again to cancel.";
export const UNKNOWN_PAD_PROMPT = "Unknown pad layout: pick from the list";
export const STICK_THRESHOLD_HINT = "How far the stick must be pushed to hold the action";
export const ADD_BINDING_PLACEHOLDER = "Search keys, buttons and sticks";
export const NETWORK_UNAVAILABLE_TEXT = "This editor has nowhere to keep network play settings for the project.";
export const MULTIPLAYER_PLAY_SECTION_TITLE = "Multiplayer Play";
export const SIMULATED_NETWORK_SECTION_TITLE = "Simulated network";
export const CLIENT_COUNT_HINT = `Client sessions Play starts beside the server (${NO_PLAY_CLIENTS} to ${MAX_PLAY_CLIENTS}), each in its own Game panel; ${NO_PLAY_CLIENTS} plays single-player. During a multiplayer Play the edited world is the server and the Game view shows it.`;
export const CONDITIONS_NOTE = "Each client's link to the server, both ways: a message arrives after the one-way latency plus up to the jitter; a lost one (loss is its chance) arrives the retransmit delay later and holds back everything sent after it. Saved conditions apply to running clients at once.";
export const NETWORK_FIELD_LABELS: Readonly<Record<NetworkPlayField, string>> = {
    clientCount: "Clients",
    oneWayLatencyMs: "One-way latency (ms)",
    jitterMs: "Jitter (ms)",
    lossFraction: "Loss (0 to 1)",
    retransmitDelayMs: "Retransmit delay (ms)",
};
export const CLIENT_COUNT_FIELD: NetworkPlayField = "clientCount";

export function missingInputMapText(path: string): string {
    return `The manifest binds the input map to ${path}, which does not exist.`;
}

export function brokenInputMapText(path: string): string {
    return `${path} cannot be edited here; fix it by hand:`;
}

export function createInputMapText(path: string): string {
    return `Create ${path}`;
}
