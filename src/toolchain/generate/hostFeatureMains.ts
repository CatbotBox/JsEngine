import {AUDIO_SYSTEMS} from "../../engine/audio";
import {canHostCoop, COOP_SYSTEMS, endCoop, hostCoop, hostedJoinAddressesOf, leaveCoop, savedJoinAddresses} from "../../engine/coop";
import {COOP_MENU_SYSTEMS} from "../../engine/coop/menu";
import {HostFiles, hostFilesOf} from "../../engine/hostFiles";
import {HOST_WINDOW_SYSTEMS} from "../../engine/hostWindow";
import {GAMEPAD_SYSTEMS, TOUCH_CONTROL_SYSTEMS} from "../../engine/input";
import {boardResultOf, LEADERBOARD_SYSTEMS, leaderboardsOf, playerNameText, RestedRefresh, scoreLineText, scoreResultOf, shownLeaderboardOf, teamResultOf} from "../../engine/leaderboards";
import {NAME_MENU_SYSTEMS} from "../../engine/leaderboards/menu";
import {LocalGameServer, NETWORK_SYSTEMS} from "../../engine/network";
import {LaunchParameters} from "../../engine/project";
import {PROJECT_UI_FONTS} from "../../engine/project/projectUiFont";
import {DEFAULT_KEEP_SCREEN_ON} from "../../engine/project/projectManifest";
import {lastingWorldOf} from "../../engine/project/projectTargets";
import type {ProjectManifest} from "../../engine/project/projectManifest";
import {DevicePixelRatio} from "../../engine/rendering";
import type {RenderBackendKind} from "../../engine/rendering";
import {changeSetting, GAME_SETTINGS_SYSTEMS, resetGameSettings, useGameSettings} from "../../engine/gameSettings";
import {moveCharacterHere, PLAYER_SYSTEMS, playerKeyringOf, startAsNewPlayer} from "../../engine/players";
import {SaveData, saveDataOf} from "../../engine/saveData";
import type {System, SystemCtor} from "../../engine/core/system";
import {UI_SCREEN_FIT_SYSTEMS} from "../../engine/ui";
import {UI_NODE_TYPE_NAMES} from "../../engine/ui/node/uiNodeTypeNames";
import {engineSystemListOf} from "./engineCatalog";
import type {CatalogSystemList} from "./engineCatalog";
import type {ModuleExport} from "./generatedModule";
import type {ProjectReachability} from "./reachability";

export const HostFeatureCall = {
    WithHostArguments: "withHostArguments",
    AwaitedWithGameName: "awaitedWithGameName",
    WithServerStart: "withServerStart",
    AwaitedWithServerPort: "awaitedWithServerPort",
    WithServerPort: "withServerPort",
    WithWorld: "withWorld",
} as const;

export type HostFeatureCall = typeof HostFeatureCall[keyof typeof HostFeatureCall];

export const HostFeatureInEditor = {
    Installed: "installed",
    Skipped: "skipped",
} as const;

export type HostFeatureInEditor = typeof HostFeatureInEditor[keyof typeof HostFeatureInEditor];

type NamedCode = Pick<Function, "name">;
type SystemList = readonly SystemCtor<System>[];

export interface HostFeatureMain {
    readonly name: string;
    readonly systemLists?: readonly SystemList[];
    readonly broughtByCode?: readonly NamedCode[];
    readonly broughtByTypes?: readonly string[];
    readonly broughtByManifest?: (manifestOrNone: ProjectManifest | undefined) => boolean;
    readonly skippedFor?: (manifest: ProjectManifest) => boolean;
    readonly page?: ModuleExport;
    readonly pageDisplays?: Readonly<Partial<Record<RenderBackendKind, ModuleExport>>>;
    readonly worker?: ModuleExport;
    readonly editorWorker?: ModuleExport;
    readonly workerBackends?: readonly RenderBackendKind[];
    readonly terminal?: ModuleExport;
    readonly call?: HostFeatureCall;
    readonly workerCall?: HostFeatureCall;
    readonly editorWorkerCall?: HostFeatureCall;
    readonly inEditor?: HostFeatureInEditor;
}

function usesPixelUiFont(manifest: ProjectManifest): boolean {
    return manifest.uiFont === PROJECT_UI_FONTS.pixel;
}

function keepsScreenOn(manifestOrNone: ProjectManifest | undefined): boolean {
    return manifestOrNone?.keepScreenOn ?? DEFAULT_KEEP_SCREEN_ON;
}

export const HOST_FEATURE_MAINS: readonly HostFeatureMain[] = [
    {
        name: "audio",
        systemLists: [AUDIO_SYSTEMS],
        page: {entryPoint: "hosts/web/audio", name: "webAudioPageFeature"},
        worker: {entryPoint: "hosts/web/worker/hostCommands", name: "installPageHostCommands"},
    },
    {
        name: "gamepad",
        systemLists: [GAMEPAD_SYSTEMS],
        page: {entryPoint: "hosts/web/gamepad", name: "GAMEPAD_PAGE_FEATURE"},
        worker: {entryPoint: "hosts/web/worker/hostCommands", name: "installPageHostCommands"},
    },
    {
        name: "touchControls",
        systemLists: [TOUCH_CONTROL_SYSTEMS],
        page: {entryPoint: "hosts/web/touchControls", name: "TOUCH_CONTROLS_PAGE_FEATURE"},
        worker: {entryPoint: "hosts/web/worker/hostCommands", name: "installPageHostCommands"},
    },
    {
        name: "window",
        systemLists: [HOST_WINDOW_SYSTEMS],
        page: {entryPoint: "hosts/web/window", name: "WINDOW_PAGE_FEATURE"},
        worker: {entryPoint: "hosts/web/worker/hostCommands", name: "installPageHostCommands"},
    },
    {
        name: "host files",
        broughtByCode: [HostFiles, hostFilesOf],
        page: {entryPoint: "hosts/web/hostFiles", name: "HOST_FILES_PAGE_FEATURE"},
        worker: {entryPoint: "hosts/web/worker/hostCommands", name: "installPageHostCommands"},
    },
    {
        name: "keep screen on",
        broughtByManifest: keepsScreenOn,
        page: {entryPoint: "hosts/web/screenWake", name: "KEEP_SCREEN_ON_PAGE_FEATURE"},
    },
    {
        name: "landscape",
        broughtByManifest: manifestOrNone => manifestOrNone?.orientation === "landscape",
        page: {entryPoint: "hosts/web/screenOrientation", name: "LANDSCAPE_PAGE_FEATURE"},
    },
    {
        name: "portrait",
        broughtByManifest: manifestOrNone => manifestOrNone?.orientation === "portrait",
        page: {entryPoint: "hosts/web/screenOrientation", name: "PORTRAIT_PAGE_FEATURE"},
    },
    {
        name: "network",
        systemLists: [NETWORK_SYSTEMS],
        worker: {entryPoint: "hosts/web/worker/network", name: "installNetworkClient"},
        terminal: {entryPoint: "hosts/terminal", name: "installNetworkClient"},
    },
    {
        name: "lasting world",
        broughtByManifest: manifestOrNone => lastingWorldOf(manifestOrNone?.targets) !== undefined,
        worker: {entryPoint: "engine/lastingWorlds", name: "installWorldJoining"},
        terminal: {entryPoint: "engine/lastingWorlds", name: "installWorldJoining"},
        call: HostFeatureCall.WithWorld,
        inEditor: HostFeatureInEditor.Skipped,
    },
    {
        name: "local game server",
        systemLists: [COOP_SYSTEMS, COOP_MENU_SYSTEMS],
        broughtByCode: [LocalGameServer, canHostCoop, hostCoop, leaveCoop, endCoop, hostedJoinAddressesOf],
        worker: {entryPoint: "hosts/web/worker/localGameServer", name: "installLocalGameServer"},
        editorWorker: {entryPoint: "editor/launch/gameServer", name: "installEditorGameServer"},
        terminal: {entryPoint: "hosts/server", name: "installLocalGameServer"},
        call: HostFeatureCall.WithServerStart,
        workerCall: HostFeatureCall.AwaitedWithServerPort,
        editorWorkerCall: HostFeatureCall.WithServerPort,
    },
    {
        name: "launch parameters",
        broughtByCode: [LaunchParameters],
        worker: {entryPoint: "hosts/web/worker/launchParameters", name: "installLaunchParameters"},
        terminal: {entryPoint: "hosts/terminal/launchParameters", name: "installLaunchParameters"},
    },
    {
        name: "device pixel ratio",
        systemLists: [UI_SCREEN_FIT_SYSTEMS],
        broughtByCode: [DevicePixelRatio],
        pageDisplays: {
            pixels: {entryPoint: "hosts/web/pixels", name: "pixelCanvasDisplayAtDevicePixels"},
            gpu: {entryPoint: "hosts/web/gpu", name: "gpuCanvasDisplayAtDevicePixels"},
        },
        worker: {entryPoint: "hosts/web/worker/devicePixelRatio", name: "installDevicePixelRatio"},
        inEditor: HostFeatureInEditor.Skipped,
    },
    {
        name: "save data",
        systemLists: [GAME_SETTINGS_SYSTEMS, COOP_SYSTEMS, COOP_MENU_SYSTEMS, LEADERBOARD_SYSTEMS, NAME_MENU_SYSTEMS, PLAYER_SYSTEMS],
        broughtByCode: [SaveData, saveDataOf, useGameSettings, changeSetting, resetGameSettings, savedJoinAddresses, leaderboardsOf, RestedRefresh, scoreLineText, scoreResultOf, playerNameText, shownLeaderboardOf, teamResultOf, boardResultOf, playerKeyringOf, moveCharacterHere, startAsNewPlayer],
        worker: {entryPoint: "hosts/web/worker/saveData", name: "installSaveData"},
        terminal: {entryPoint: "hosts/terminal/saveData", name: "installSaveData"},
        call: HostFeatureCall.AwaitedWithGameName,
        inEditor: HostFeatureInEditor.Skipped,
    },
    {
        name: "ui font",
        broughtByTypes: UI_NODE_TYPE_NAMES,
        skippedFor: usesPixelUiFont,
        worker: {entryPoint: "engine/ui/font", name: "installDefaultUiFontText"},
        workerBackends: ["pixels", "gpu"],
        call: HostFeatureCall.WithWorld,
    },
    {
        name: "ui fonts",
        broughtByTypes: ["UiFonts"],
        skippedFor: usesPixelUiFont,
        worker: {entryPoint: "engine/ui/font", name: "installUiFonts"},
        workerBackends: ["pixels", "gpu"],
        call: HostFeatureCall.WithWorld,
    },
];

const NO_CODE: readonly NamedCode[] = [];
const NO_SYSTEM_LISTS: readonly SystemList[] = [];
const NO_TYPES: readonly string[] = [];

export type HostFeatureReachability = Pick<ProjectReachability, "engineSystemLists" | "engineCodeNames" | "engineSchemas">;

function broughtBySystemList(entry: HostFeatureMain, reachableSystemLists: readonly CatalogSystemList[]): boolean {
    return (entry.systemLists ?? NO_SYSTEM_LISTS).some(systems => {
        const list = engineSystemListOf(systems);
        return list !== undefined && reachableSystemLists.includes(list);
    });
}

function broughtByType(entry: HostFeatureMain, reachability: HostFeatureReachability): boolean {
    const types = entry.broughtByTypes ?? NO_TYPES;
    return reachability.engineSchemas.some(schema => types.includes(schema.name));
}

export function reachableHostFeatureMains(table: readonly HostFeatureMain[], reachability: HostFeatureReachability, manifestOrNone: ProjectManifest | undefined): HostFeatureMain[] {
    return table.filter(entry => (manifestOrNone === undefined || entry.skippedFor?.(manifestOrNone) !== true)
        && (broughtBySystemList(entry, reachability.engineSystemLists)
            || (entry.broughtByCode ?? NO_CODE).some(({name}) => reachability.engineCodeNames.has(name))
            || broughtByType(entry, reachability)
            || entry.broughtByManifest?.(manifestOrNone) === true));
}
