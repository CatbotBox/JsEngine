import * as cells from "../../backends/cells";
import * as cells2d from "../../backends/cells/2d";
import * as cells3d from "../../backends/cells/3d";
import {CELLS_SCHEMAS} from "../../backends/cells/cellsComponentSchemas";
import {CELLS_PASS_LISTS} from "../../backends/cells/cellsStandardPasses";
import * as gpu from "../../backends/gpu";
import * as gpu2d from "../../backends/gpu/2d";
import {GPU_HOST_SCHEMAS, GPU_SCHEMAS} from "../../backends/gpu/gpuComponentSchemas";
import {GPU_PASS_LISTS} from "../../backends/gpu/gpuStandardPasses";
import * as pixels from "../../backends/pixels";
import * as pixels2d from "../../backends/pixels/2d";
import * as pixels3d from "../../backends/pixels/3d";
import {PIXELS_SCHEMAS} from "../../backends/pixels/pixelsComponentSchemas";
import {PIXELS_PASS_LISTS} from "../../backends/pixels/pixelsStandardPasses";
import * as animation from "../../engine/animation";
import * as assets from "../../engine/assets";
import {BUILTIN_IMAGE_DECODERS} from "../../engine/assets/image/builtinDecoders";
import type {ImageDecoderEntry} from "../../engine/assets/image/decodedImage";
import * as audio from "../../engine/audio";
import * as audioMusic from "../../engine/audio/music";
import * as cameraControllers2d from "../../engine/cameraControllers/2d";
import * as cameraControllers3d from "../../engine/cameraControllers/3d";
import * as coop from "../../engine/coop";
import * as coopMenu from "../../engine/coop/menu";
import * as core from "../../engine/core";
import {RootSystemGroup} from "../../engine/core/rootSystemGroup";
import type {System, SystemCtor} from "../../engine/core/system";
import * as hostedWorlds from "../../engine/hostedWorlds";
import * as gameSettings from "../../engine/gameSettings";
import * as hostWindow from "../../engine/hostWindow";
import * as input from "../../engine/input";
import * as items from "../../engine/items";
import * as interaction from "../../engine/interaction";
import * as leaderboards from "../../engine/leaderboards";
import * as leaderboardsMenu from "../../engine/leaderboards/menu";
import * as math from "../../engine/math";
import {RANDOM_SCHEMA_ENTRY} from "../../engine/math/randomSchema";
import * as motion from "../../engine/motion";
import * as network from "../../engine/network";
import * as particles from "../../engine/particles";
import * as tileMaps from "../../engine/tileMaps";
import * as onlineTileMaps from "../../engine/tileMaps/online";
import * as pathfinding from "../../engine/pathfinding";
import * as physics from "../../engine/physics";
import * as players from "../../engine/players";
import * as rendering from "../../engine/rendering";
import * as rendering2d from "../../engine/rendering/2d";
import * as rendering3d from "../../engine/rendering/3d";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {RENDER_PASS_REQUIRED_TYPES} from "../../engine/rendering/renderPassTypes";
import type {RequiredTypeAlternatives} from "../../engine/rendering/renderPassTypes";
import * as scene from "../../engine/scene";
import {ENGINE_SCHEMAS} from "../../engine/scene/engineComponentSchemas";
import * as tasks from "../../engine/tasks";
import type {FieldSchema, FieldType} from "../../engine/scene/fieldSchema";
import type {SchemaEntry} from "../../engine/scene/schemaEntries";
import * as translation from "../../engine/translation";
import * as ui from "../../engine/ui";
import * as uiAudio from "../../engine/ui/audio";
import * as uiCodeArea from "../../engine/ui/codeArea";
import * as uiCurve from "../../engine/ui/curve";
import * as uiFont from "../../engine/ui/font";
import * as uiGameMenu from "../../engine/ui/gameMenu";
import * as uiGrid from "../../engine/ui/grid";
import * as uiLines from "../../engine/ui/lines";
import * as uiNotice from "../../engine/ui/notice";
import * as uiRichText from "../../engine/ui/richText";
import * as uiTextArea from "../../engine/ui/textArea";
import type {AnyCtor} from "../../engine/util/tokenUtils";

export interface SourceExport {
    readonly entryPoint: string;
    readonly name: string;
}

export type CatalogRole = "component" | "resource" | "assetType";

export interface CatalogSchema {
    readonly source: SourceExport;
    readonly role: CatalogRole;
    readonly name: string;
    readonly className?: string;
    readonly assetKinds: readonly string[];
    readonly resourceFields?: readonly FieldSchema[];
    readonly namedByCode: boolean;
}

export interface CatalogPassList {
    readonly source: SourceExport;
    readonly requiredTypes: readonly RequiredTypeAlternatives[];
}

export interface CatalogBackend {
    readonly kind: RenderBackendKind;
    readonly hostSchemas: readonly CatalogSchema[];
    readonly passLists: readonly CatalogPassList[];
}

export interface CatalogImageDecoder {
    readonly source: SourceExport;
    readonly extensions: readonly string[];
}

export interface DataTypeRule {
    readonly typeName: string;
    readonly matches: (fields: unknown) => boolean;
}

export interface CatalogSystemList {
    readonly source: SourceExport;
    readonly broughtBy: readonly string[];
    readonly broughtByCode?: readonly string[];
    readonly broughtByData?: readonly DataTypeRule[];
}

export interface CatalogCodeExport {
    readonly source: SourceExport;
    readonly brings: string;
}

interface SourceModule {
    readonly entryPoint: string;
    readonly exports: object;
}

type CodeExport = AnyCtor | ((...args: never[]) => unknown);

interface SystemListRule {
    readonly systems: readonly SystemCtor<System>[];
    readonly broughtBy: readonly SchemaEntry[];
    readonly broughtByCode?: readonly CodeExport[];
    readonly broughtByData?: readonly DataTypeRule[];
}

interface CodeExportRule {
    readonly exports: readonly unknown[];
    readonly brings: SchemaEntry;
}

const ENGINE_SCHEMA_MODULES: readonly SourceModule[] = [
    {entryPoint: "engine/animation", exports: animation},
    {entryPoint: "engine/cameraControllers/2d", exports: cameraControllers2d},
    {entryPoint: "engine/cameraControllers/3d", exports: cameraControllers3d},
    {entryPoint: "engine/coop", exports: coop},
    {entryPoint: "engine/coop/menu", exports: coopMenu},
    {entryPoint: "engine/core", exports: core},
    {entryPoint: "engine/audio", exports: audio},
    {entryPoint: "engine/audio/music", exports: audioMusic},
    {entryPoint: "engine/input", exports: input},
    {entryPoint: "engine/interaction", exports: interaction},
    {entryPoint: "engine/gameSettings", exports: gameSettings},
    {entryPoint: "engine/hostWindow", exports: hostWindow},
    {entryPoint: "engine/leaderboards", exports: leaderboards},
    {entryPoint: "engine/players", exports: players},
    {entryPoint: "engine/items", exports: items},
    {entryPoint: "engine/leaderboards/menu", exports: leaderboardsMenu},
    {entryPoint: "engine/math", exports: math},
    {entryPoint: "engine/motion", exports: motion},
    {entryPoint: "engine/particles", exports: particles},
    {entryPoint: "engine/tileMaps", exports: tileMaps},
    {entryPoint: "engine/tileMaps/online", exports: onlineTileMaps},
    {entryPoint: "engine/pathfinding", exports: pathfinding},
    {entryPoint: "engine/physics", exports: physics},
    {entryPoint: "engine/rendering/2d", exports: rendering2d},
    {entryPoint: "engine/rendering/3d", exports: rendering3d},
    {entryPoint: "engine/rendering", exports: rendering},
    {entryPoint: "engine/scene", exports: scene},
    {entryPoint: "engine/tasks", exports: tasks},
    {entryPoint: "engine/hostedWorlds", exports: hostedWorlds},
    {entryPoint: "engine/translation", exports: translation},
    {entryPoint: "engine/ui", exports: ui},
    {entryPoint: "engine/ui/audio", exports: uiAudio},
    {entryPoint: "engine/ui/codeArea", exports: uiCodeArea},
    {entryPoint: "engine/ui/curve", exports: uiCurve},
    {entryPoint: "engine/ui/font", exports: uiFont},
    {entryPoint: "engine/ui/gameMenu", exports: uiGameMenu},
    {entryPoint: "engine/ui/grid", exports: uiGrid},
    {entryPoint: "engine/ui/lines", exports: uiLines},
    {entryPoint: "engine/ui/notice", exports: uiNotice},
    {entryPoint: "engine/ui/richText", exports: uiRichText},
    {entryPoint: "engine/ui/textArea", exports: uiTextArea},
    {entryPoint: "engine/network", exports: network},
    {entryPoint: "engine/assets", exports: assets},
];

const BACKEND_SCHEMA_MODULES: readonly SourceModule[] = [
    {entryPoint: "backends/cells", exports: cells},
    {entryPoint: "backends/cells/2d", exports: cells2d},
    {entryPoint: "backends/cells/3d", exports: cells3d},
    {entryPoint: "backends/pixels", exports: pixels},
    {entryPoint: "backends/pixels/2d", exports: pixels2d},
    {entryPoint: "backends/pixels/3d", exports: pixels3d},
    {entryPoint: "backends/gpu", exports: gpu},
];

const PASS_LIST_MODULES: readonly SourceModule[] = [
    {entryPoint: "backends/cells/2d", exports: cells2d},
    {entryPoint: "backends/cells/3d", exports: cells3d},
    {entryPoint: "backends/cells", exports: cells},
    {entryPoint: "backends/pixels/2d", exports: pixels2d},
    {entryPoint: "backends/pixels/3d", exports: pixels3d},
    {entryPoint: "backends/pixels", exports: pixels},
    {entryPoint: "backends/gpu/2d", exports: gpu2d},
    {entryPoint: "backends/gpu", exports: gpu},
];

const IMAGE_DECODER_MODULES: readonly SourceModule[] = [
    {entryPoint: "engine/assets", exports: assets},
];

const ABSTRACT_ENGINE_SYSTEMS: ReadonlySet<unknown> = new Set([core.System, core.SystemGroup, core.RerunSystem, core.PresentationSystemGroup]);

const SYSTEM_LIST_MODULES: readonly SourceModule[] = [
    {entryPoint: "engine/animation", exports: animation},
    {entryPoint: "engine/cameraControllers/2d", exports: cameraControllers2d},
    {entryPoint: "engine/cameraControllers/3d", exports: cameraControllers3d},
    {entryPoint: "engine/particles", exports: particles},
    {entryPoint: "engine/tileMaps", exports: tileMaps},
    {entryPoint: "engine/tileMaps/online", exports: onlineTileMaps},
    {entryPoint: "engine/pathfinding", exports: pathfinding},
    {entryPoint: "engine/physics", exports: physics},
    {entryPoint: "engine/audio", exports: audio},
    {entryPoint: "engine/audio/music", exports: audioMusic},
    {entryPoint: "engine/motion", exports: motion},
    {entryPoint: "engine/ui", exports: ui},
    {entryPoint: "engine/ui/audio", exports: uiAudio},
    {entryPoint: "engine/ui/codeArea", exports: uiCodeArea},
    {entryPoint: "engine/ui/curve", exports: uiCurve},
    {entryPoint: "engine/ui/gameMenu", exports: uiGameMenu},
    {entryPoint: "engine/ui/grid", exports: uiGrid},
    {entryPoint: "engine/ui/notice", exports: uiNotice},
    {entryPoint: "engine/ui/richText", exports: uiRichText},
    {entryPoint: "engine/ui/textArea", exports: uiTextArea},
    {entryPoint: "engine/input", exports: input},
    {entryPoint: "engine/interaction", exports: interaction},
    {entryPoint: "engine/gameSettings", exports: gameSettings},
    {entryPoint: "engine/hostWindow", exports: hostWindow},
    {entryPoint: "engine/leaderboards", exports: leaderboards},
    {entryPoint: "engine/players", exports: players},
    {entryPoint: "engine/items", exports: items},
    {entryPoint: "engine/leaderboards/menu", exports: leaderboardsMenu},
    {entryPoint: "engine/network", exports: network},
    {entryPoint: "engine/coop", exports: coop},
    {entryPoint: "engine/coop/menu", exports: coopMenu},
    {entryPoint: "engine/tasks", exports: tasks},
    {entryPoint: "engine/hostedWorlds", exports: hostedWorlds},
];

const SYSTEM_LIST_RULES: readonly SystemListRule[] = [
    {
        systems: physics.PHYSICS_SYSTEMS,
        broughtBy: [
            physics.SPHERE_COLLIDER_SCHEMA_ENTRY,
            physics.AABB_COLLIDER_SCHEMA_ENTRY,
            physics.BOX_COLLIDER_SCHEMA_ENTRY,
            physics.CAPSULE_COLLIDER_SCHEMA_ENTRY,
            physics.PHYSICS_BODY_SCHEMA_ENTRY,
            tileMaps.TILE_COLLIDER_SCHEMA_ENTRY,
        ],
        broughtByCode: [physics.ContactEvents, physics.PhysicsCasts],
    },
    {
        systems: physics.CAPSULE_COLLIDER_SYSTEMS,
        broughtBy: [physics.CAPSULE_COLLIDER_SCHEMA_ENTRY],
    },
    {
        systems: physics.RIGID_BODY_SYSTEMS,
        broughtBy: [physics.PHYSICS_BODY_SCHEMA_ENTRY],
    },
    {
        systems: motion.ANGULAR_MOTION_SYSTEMS,
        broughtBy: [motion.ANGULAR_VELOCITY_SCHEMA_ENTRY],
    },
    {systems: cameraControllers2d.PAN_CAMERA_SYSTEMS, broughtBy: [cameraControllers2d.PAN_CAMERA_SCHEMA_ENTRY]},
    {systems: cameraControllers2d.CAMERA_SHAKE_SYSTEMS, broughtBy: [], broughtByCode: [cameraControllers2d.CameraShake, cameraControllers2d.shakeCamera]},
    {systems: cameraControllers3d.FLY_CAMERA_SYSTEMS, broughtBy: [cameraControllers3d.FLY_CAMERA_SCHEMA_ENTRY]},
    {
        systems: ui.UI_INPUT_SYSTEMS,
        broughtBy: [
            ui.UI_INTERACTABLE_SCHEMA_ENTRY,
            ui.UI_BUTTON_SCHEMA_ENTRY,
            ui.UI_TOGGLE_SCHEMA_ENTRY,
            ui.UI_SLIDER_SCHEMA_ENTRY,
            ui.UI_SCROLL_SCHEMA_ENTRY,
            ui.UI_FOCUSABLE_SCHEMA_ENTRY,
            ui.UI_FOCUS_SCOPE_SCHEMA_ENTRY,
            ui.UI_SHORTCUT_SCHEMA_ENTRY,
            ui.UI_TEXT_FIELD_SCHEMA_ENTRY,
            ui.UI_NUMBER_FIELD_SCHEMA_ENTRY,
            ui.UI_VECTOR_FIELD_SCHEMA_ENTRY,
            ui.UI_COLOR_FIELD_SCHEMA_ENTRY,
            ui.UI_DROPDOWN_SCHEMA_ENTRY,
            ui.UI_POPUP_SCHEMA_ENTRY,
            ui.UI_MODAL_SCHEMA_ENTRY,
            ui.UI_TOOLTIP_SCHEMA_ENTRY,
            ui.UI_HIT_TEST_SCHEMA_ENTRY,
            ui.UI_LIST_SCHEMA_ENTRY,
            ui.UI_TREE_VIEW_SCHEMA_ENTRY,
            ui.UI_DRAGGABLE_SCHEMA_ENTRY,
            ui.UI_DROP_TARGET_SCHEMA_ENTRY,
            ui.UI_MENU_SCHEMA_ENTRY,
            ui.UI_MENU_BAR_SCHEMA_ENTRY,
            ui.UI_SPLIT_SCHEMA_ENTRY,
            ui.UI_TABS_SCHEMA_ENTRY,
            ui.UI_DOCK_SCHEMA_ENTRY,
            ui.UI_FOLDOUT_SCHEMA_ENTRY,
            ui.UI_PICKER_SCHEMA_ENTRY,
            ui.UI_BIND_BUTTON_SCHEMA_ENTRY,
            uiAudio.UI_AUDIO_PREVIEW_SCHEMA_ENTRY,
            uiCurve.UI_CURVE_GRAPH_SCHEMA_ENTRY,
            uiGrid.UI_GRID_SCHEMA_ENTRY,
            uiNotice.UI_TOAST_SCHEMA_ENTRY,
            uiTextArea.UI_TEXT_AREA_SCHEMA_ENTRY,
            uiCodeArea.UI_CODE_AREA_SCHEMA_ENTRY,
            uiRichText.UI_RICH_TEXT_SCHEMA_ENTRY,
            ui.UI_BLOCKS_GAME_INPUT_SCHEMA_ENTRY,
        ],
        broughtByCode: [ui.UiEvents, hostedWorlds.HostedWorldView],
    },
    {
        systems: ui.UI_SCROLL_LAYOUT_SYSTEMS,
        broughtBy: [ui.UI_SCROLL_SCHEMA_ENTRY, ui.UI_DROPDOWN_SCHEMA_ENTRY, ui.UI_LIST_SCHEMA_ENTRY, ui.UI_TREE_VIEW_SCHEMA_ENTRY, ui.UI_TABS_SCHEMA_ENTRY, ui.UI_DOCK_SCHEMA_ENTRY, ui.UI_PICKER_SCHEMA_ENTRY, uiGrid.UI_GRID_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_SCREEN_FIT_SYSTEMS,
        broughtBy: [ui.UI_SCREEN_FIT_SCHEMA_ENTRY],
        broughtByCode: [ui.UiScreenFit],
    },
    {
        systems: ui.UI_BUTTON_SYSTEMS,
        broughtBy: [ui.UI_BUTTON_SCHEMA_ENTRY, ui.UI_TOGGLE_SCHEMA_ENTRY, ui.UI_SLIDER_SCHEMA_ENTRY, ui.UI_DROPDOWN_SCHEMA_ENTRY, ui.UI_COLOR_FIELD_SCHEMA_ENTRY, ui.UI_BIND_BUTTON_SCHEMA_ENTRY, uiAudio.UI_AUDIO_PREVIEW_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_TOGGLE_SYSTEMS,
        broughtBy: [ui.UI_TOGGLE_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_SLIDER_SYSTEMS,
        broughtBy: [ui.UI_SLIDER_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_NUMBER_FIELD_SYSTEMS,
        broughtBy: [ui.UI_NUMBER_FIELD_SCHEMA_ENTRY, ui.UI_VECTOR_FIELD_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_VECTOR_FIELD_SYSTEMS,
        broughtBy: [ui.UI_VECTOR_FIELD_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_POPUP_SYSTEMS,
        broughtBy: [ui.UI_POPUP_SCHEMA_ENTRY, ui.UI_DROPDOWN_SCHEMA_ENTRY, ui.UI_TOOLTIP_SCHEMA_ENTRY, ui.UI_MENU_SCHEMA_ENTRY, ui.UI_MENU_BAR_SCHEMA_ENTRY, ui.UI_COLOR_FIELD_SCHEMA_ENTRY, ui.UI_PICKER_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_COLOR_FIELD_SYSTEMS,
        broughtBy: [ui.UI_COLOR_FIELD_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_DROPDOWN_SYSTEMS,
        broughtBy: [ui.UI_DROPDOWN_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_MODAL_SYSTEMS,
        broughtBy: [ui.UI_MODAL_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_TOOLTIP_SYSTEMS,
        broughtBy: [ui.UI_TOOLTIP_SCHEMA_ENTRY, ui.UI_MENU_SCHEMA_ENTRY, ui.UI_MENU_BAR_SCHEMA_ENTRY],
    },
    {
        systems: uiAudio.UI_AUDIO_PREVIEW_SYSTEMS,
        broughtBy: [uiAudio.UI_AUDIO_PREVIEW_SCHEMA_ENTRY],
    },
    {
        systems: uiCurve.UI_CURVE_GRAPH_SYSTEMS,
        broughtBy: [uiCurve.UI_CURVE_GRAPH_SCHEMA_ENTRY],
    },
    {
        systems: uiGrid.UI_GRID_SYSTEMS,
        broughtBy: [uiGrid.UI_GRID_SCHEMA_ENTRY],
    },
    {
        systems: ui.CONTROL_HINT_SYSTEMS,
        broughtBy: [ui.CONTROL_HINT_TEXT_SCHEMA_ENTRY],
    },
    {
        systems: uiGameMenu.QUIT_OFFER_SYSTEMS,
        broughtBy: [uiGameMenu.QUIT_OFFER_SCHEMA_ENTRY],
    },
    {
        systems: gameSettings.GAME_SETTINGS_SYSTEMS,
        broughtBy: [gameSettings.SETTING_ROW_SCHEMA_ENTRY],
    },
    {
        systems: uiNotice.UI_TOAST_SYSTEMS,
        broughtBy: [uiNotice.UI_TOAST_SCHEMA_ENTRY],
    },
    {
        systems: uiTextArea.UI_TEXT_AREA_SYSTEMS,
        broughtBy: [uiTextArea.UI_TEXT_AREA_SCHEMA_ENTRY],
    },
    {
        systems: uiCodeArea.UI_CODE_AREA_SYSTEMS,
        broughtBy: [uiCodeArea.UI_CODE_AREA_SCHEMA_ENTRY],
    },
    {
        systems: uiRichText.UI_RICH_TEXT_SYSTEMS,
        broughtBy: [uiRichText.UI_RICH_TEXT_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_LIST_SYSTEMS,
        broughtBy: [ui.UI_LIST_SCHEMA_ENTRY, ui.UI_TREE_VIEW_SCHEMA_ENTRY, ui.UI_PICKER_SCHEMA_ENTRY, uiGrid.UI_GRID_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_TREE_VIEW_SYSTEMS,
        broughtBy: [ui.UI_TREE_VIEW_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_DRAG_DROP_SYSTEMS,
        broughtBy: [ui.UI_DRAGGABLE_SCHEMA_ENTRY, ui.UI_DROP_TARGET_SCHEMA_ENTRY, ui.UI_TREE_VIEW_SCHEMA_ENTRY, ui.UI_DOCK_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_MENU_SYSTEMS,
        broughtBy: [ui.UI_MENU_SCHEMA_ENTRY, ui.UI_MENU_BAR_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_SPLIT_SYSTEMS,
        broughtBy: [ui.UI_SPLIT_SCHEMA_ENTRY, ui.UI_DOCK_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_TABS_SYSTEMS,
        broughtBy: [ui.UI_TABS_SCHEMA_ENTRY, ui.UI_DOCK_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_DOCK_SYSTEMS,
        broughtBy: [ui.UI_DOCK_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_FOLDOUT_SYSTEMS,
        broughtBy: [ui.UI_FOLDOUT_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_PICKER_SYSTEMS,
        broughtBy: [ui.UI_PICKER_SCHEMA_ENTRY],
    },
    {
        systems: ui.UI_BIND_BUTTON_SYSTEMS,
        broughtBy: [ui.UI_BIND_BUTTON_SCHEMA_ENTRY],
    },
    {
        systems: particles.PARTICLE_SYSTEMS,
        broughtBy: [particles.PARTICLE_EFFECT_SCHEMA_ENTRY, particles.PARTICLE_EMITTER_SCHEMA_ENTRY],
        broughtByCode: [particles.Particles, particles.particlesOf],
    },
    {
        systems: particles.PARTICLE_SPRITE_SYSTEMS,
        broughtBy: [],
        broughtByCode: [particles.ParticleLayer],
        broughtByData: [{typeName: particles.PARTICLE_EFFECT_TYPE_NAME, matches: particles.particleEffectShowsPictures}],
    },
    {
        systems: particles.PARTICLE_MESH_SYSTEMS,
        broughtBy: [],
        broughtByCode: [particles.ParticleLayer],
        broughtByData: [{typeName: particles.PARTICLE_EFFECT_TYPE_NAME, matches: particles.particleEffectShowsMeshes}],
    },
    {systems: tileMaps.TILE_MAP_SYSTEMS, broughtBy: [tileMaps.TILE_MAP_SCHEMA_ENTRY, tileMaps.TILE_SET_SCHEMA_ENTRY]},
    {systems: tileMaps.TILE_COLLIDER_SYSTEMS, broughtBy: [tileMaps.TILE_COLLIDER_SCHEMA_ENTRY]},
    {systems: pathfinding.TILE_PATH_SYSTEMS, broughtBy: [pathfinding.PATH_TILES_SCHEMA_ENTRY]},
    {systems: pathfinding.COLLIDER_PATH_SYSTEMS, broughtBy: [pathfinding.PATH_COLLIDERS_SCHEMA_ENTRY]},
    {systems: pathfinding.PATH_FOLLOW_SYSTEMS, broughtBy: [pathfinding.PATH_FOLLOWER_SCHEMA_ENTRY]},
    {systems: animation.SPRITE_ANIMATION_SYSTEMS, broughtBy: [animation.SPRITE_ANIMATOR_SCHEMA_ENTRY]},
    {
        systems: audio.AUDIO_SYSTEMS,
        broughtBy: [
            audio.AUDIO_SOURCE_SCHEMA_ENTRY,
            audio.AUDIO_ONE_SHOT_SCHEMA_ENTRY,
            audio.AUDIO_LISTENER_SCHEMA_ENTRY,
            audio.AUDIO_MIXER_SCHEMA_ENTRY,
            uiAudio.UI_AUDIO_PREVIEW_SCHEMA_ENTRY,
        ],
        broughtByCode: [audioMusic.MusicPlayer, audio.playVariedSound],
    },
    {
        systems: audioMusic.MUSIC_PLAYER_SYSTEMS,
        broughtBy: [],
        broughtByCode: [audioMusic.MusicPlayer],
    },
    {
        systems: animation.TWEEN_POSITION_SYSTEMS,
        broughtBy: [animation.TWEEN_POSITION_SCHEMA_ENTRY],
    },
    {
        systems: animation.TWEEN_SCALE_SYSTEMS,
        broughtBy: [animation.TWEEN_SCALE_SCHEMA_ENTRY],
    },
    {
        systems: animation.TWEEN_ROTATION_SYSTEMS,
        broughtBy: [animation.TWEEN_ROTATION_SCHEMA_ENTRY],
    },
    {
        systems: animation.TWEEN_SPRITE_TINT_SYSTEMS,
        broughtBy: [animation.TWEEN_SPRITE_TINT_SCHEMA_ENTRY],
    },
    {
        systems: animation.TWEEN_SPRITE_OPACITY_SYSTEMS,
        broughtBy: [animation.TWEEN_SPRITE_OPACITY_SCHEMA_ENTRY],
    },
    {
        systems: animation.TWEEN_UI_OFFSET_SYSTEMS,
        broughtBy: [animation.TWEEN_UI_OFFSET_SCHEMA_ENTRY],
    },
    {
        systems: animation.TWEEN_UI_IMAGE_OPACITY_SYSTEMS,
        broughtBy: [animation.TWEEN_UI_IMAGE_OPACITY_SCHEMA_ENTRY],
    },
    {
        systems: animation.TWEEN_UI_IMAGE_TINT_SYSTEMS,
        broughtBy: [animation.TWEEN_UI_IMAGE_TINT_SCHEMA_ENTRY],
    },
    {
        systems: input.GAMEPAD_SYSTEMS,
        broughtBy: [input.GAMEPAD_SETTINGS_SCHEMA_ENTRY, input.GAMEPAD_LAYOUTS_SCHEMA_ENTRY, ui.UI_BIND_BUTTON_SCHEMA_ENTRY],
        broughtByCode: [input.Gamepads, input.rumbleEveryPad],
        broughtByData: [{typeName: input.INPUT_MAP_RESOURCE_NAME, matches: input.inputMapFieldsBindGamepad}],
    },
    {
        systems: input.TOUCH_CONTROL_SYSTEMS,
        broughtBy: [input.TOUCH_CONTROLS_SCHEMA_ENTRY],
        broughtByCode: [input.TouchControls],
    },
    {
        systems: input.LAST_INPUT_DEVICE_SYSTEMS,
        broughtBy: [ui.CONTROL_HINT_TEXT_SCHEMA_ENTRY, coopMenu.COOP_MENU_PLACE_SCHEMA_ENTRY, leaderboardsMenu.NAME_MENU_FIELD_SCHEMA_ENTRY],
        broughtByCode: [input.LastInputDevice, input.lastInputDeviceOf, input.ShownHintValues],
    },
    {
        systems: hostWindow.HOST_WINDOW_SYSTEMS,
        broughtBy: [uiGameMenu.QUIT_OFFER_SCHEMA_ENTRY, gameSettings.SETTING_ROW_SCHEMA_ENTRY],
        broughtByCode: [hostWindow.HostWindow, hostWindow.quittingOffered, hostWindow.quitWhereOffered],
    },
    {
        systems: network.NETWORK_SYSTEMS,
        broughtBy: [
            network.NETWORK_CONNECTION_SCHEMA_ENTRY,
            network.NETWORK_SETTINGS_SCHEMA_ENTRY,
            network.GHOST_SCHEMA_ENTRY,
            network.GHOST_OWNER_SCHEMA_ENTRY,
            network.ACTION_INPUT_SCHEMA_ENTRY,
            players.PLAYER_SETTINGS_SCHEMA_ENTRY,
            items.SHOWN_ITEM_SCHEMA_ENTRY,
            items.SHOWN_WORN_ITEMS_SCHEMA_ENTRY,
            onlineTileMaps.NETWORK_TILE_MAP_SCHEMA_ENTRY,
        ],
        broughtByCode: [network.NetworkClient, network.NetworkServer, network.ActionInput, network.GhostOwner],
    },
    {systems: onlineTileMaps.NETWORK_TILE_MAP_SYSTEMS, broughtBy: [onlineTileMaps.NETWORK_TILE_MAP_SCHEMA_ENTRY]},
    {
        systems: items.ITEM_SYSTEMS,
        broughtBy: [items.ITEM_KINDS_SCHEMA_ENTRY, items.ITEM_CONTAINER_SCHEMA_ENTRY, items.WORN_ITEMS_SCHEMA_ENTRY],
    },
    {
        systems: players.PLAYER_SYSTEMS,
        broughtBy: [players.PLAYER_SETTINGS_SCHEMA_ENTRY],
    },
    {
        systems: interaction.INTERACTION_SYSTEMS,
        broughtBy: [interaction.INTERACTOR_SCHEMA_ENTRY],
        broughtByCode: [interaction.Interactor],
    },
    {
        systems: network.LAG_COMPENSATION_SYSTEMS,
        broughtBy: [network.LAG_COMPENSATED_SCHEMA_ENTRY],
        broughtByCode: [network.LagCompensated],
    },
    {
        systems: coop.COOP_SYSTEMS,
        broughtBy: [coop.COOP_SETTINGS_SCHEMA_ENTRY, coopMenu.COOP_MENU_PLACE_SCHEMA_ENTRY],
        broughtByCode: [coop.CoopSession, coop.coopSessionOf],
    },
    {
        systems: coop.QUICK_PLAY_SYSTEMS,
        broughtBy: [],
        broughtByCode: [coop.QuickPlayOffer, coop.isQuickPlayOffered, coop.quickPlay, coop.joinMatch],
        broughtByData: [{typeName: coopMenu.COOP_MENU_BUTTON_TYPE_NAME, matches: coopMenu.coopMenuButtonQuickPlays}],
    },
    {
        systems: coopMenu.COOP_MENU_SYSTEMS,
        broughtBy: [coopMenu.COOP_MENU_PLACE_SCHEMA_ENTRY],
    },
    {
        systems: leaderboards.LEADERBOARD_SYSTEMS,
        broughtBy: [leaderboards.LEADERBOARD_SETTINGS_SCHEMA_ENTRY],
        broughtByCode: [leaderboards.Leaderboards, leaderboards.leaderboardsOf],
    },
    {
        systems: leaderboardsMenu.NAME_MENU_SYSTEMS,
        broughtBy: [leaderboardsMenu.NAME_MENU_FIELD_SCHEMA_ENTRY],
    },
    {
        systems: tasks.TASK_SYSTEMS,
        broughtBy: [],
        broughtByCode: [tasks.startTask, tasks.TaskComponent, scene.SceneLoadTask, scene.startSceneLoad, scene.loadWorldScene, hostedWorlds.startHostedWorld, hostedWorlds.HostedWorldTask, hostedWorlds.HostedWorldView],
    },
    {
        systems: hostedWorlds.HOSTED_WORLD_SYSTEMS,
        broughtBy: [],
        broughtByCode: [hostedWorlds.startHostedWorld, hostedWorlds.HostedWorldTask, hostedWorlds.HostedWorldView],
    },
    {
        systems: hostedWorlds.HOSTED_WORLD_VIEW_SYSTEMS,
        broughtBy: [],
        broughtByCode: [hostedWorlds.HostedWorldView],
    },
];

const CODE_EXPORT_RULES: readonly CodeExportRule[] = [
    {exports: [ui.openUiContextMenu], brings: ui.UI_MENU_SCHEMA_ENTRY},
    {exports: [hostedWorlds.HostedWorldView], brings: ui.UI_WORLD_VIEW_SCHEMA_ENTRY},
];

const NAMED_BY_CODE = true;
const NAMED_BY_DATA_ONLY = false;

const BACKEND_HOST_SCHEMAS: Readonly<Record<RenderBackendKind, readonly SchemaEntry[]>> = {
    cells: CELLS_SCHEMAS,
    pixels: PIXELS_SCHEMAS,
    gpu: GPU_HOST_SCHEMAS,
};

const EVERY_BACKEND_SCHEMA: readonly SchemaEntry[] = [...CELLS_SCHEMAS, ...PIXELS_SCHEMAS, ...GPU_SCHEMAS];

const BACKEND_PASS_LISTS: Readonly<Record<RenderBackendKind, readonly (readonly RenderPassCtor[])[]>> = {
    cells: CELLS_PASS_LISTS,
    pixels: PIXELS_PASS_LISTS,
    gpu: GPU_PASS_LISTS,
};

function foundSourceExport(modules: readonly SourceModule[], value: unknown): SourceExport | undefined {
    for (const module of modules) {
        const name = Object.keys(module.exports).find(key => (module.exports as Readonly<Record<string, unknown>>)[key] === value);
        if (name !== undefined) return {entryPoint: module.entryPoint, name};
    }
    return undefined;
}

function sourceExportOf(modules: readonly SourceModule[], value: unknown, label: string): SourceExport {
    const found = foundSourceExport(modules, value);
    if (found === undefined) throw new Error(`no engine entry point exports ${label}; export it from its area's barrel and list that barrel in engineCatalog.ts`);
    return found;
}

export function engineSchemaModuleExportOf(value: unknown): SourceExport | undefined {
    return foundSourceExport(ENGINE_SCHEMA_MODULES, value);
}

function namedSourceExport(modules: readonly SourceModule[], name: string): SourceExport {
    const module = modules.find(candidate => Object.keys(candidate.exports).includes(name));
    if (module === undefined) throw new Error(`no engine entry point exports ${name}; export it from its area's barrel and list that barrel in engineCatalog.ts`);
    return {entryPoint: module.entryPoint, name};
}

function collectAssetKinds(type: FieldType, kinds: Set<string>): void {
    switch (type.kind) {
        case "asset":
            kinds.add(type.assetType);
            return;
        case "list":
            collectAssetKinds(type.element, kinds);
            return;
        case "struct":
            for (const field of type.fields) collectAssetKinds(field, kinds);
            return;
        default:
            return;
    }
}

function assetKindsOfFields(fields: readonly FieldSchema[]): string[] {
    const kinds = new Set<string>();
    for (const field of fields) collectAssetKinds(field, kinds);
    return [...kinds];
}

const catalogSchemas = new Map<SchemaEntry, CatalogSchema>();

function catalogSchemaOnce(modules: readonly SourceModule[], entry: SchemaEntry, namedByCode: boolean): CatalogSchema {
    const known = catalogSchemas.get(entry);
    if (known !== undefined) return known;
    const schema = catalogSchema(modules, entry, namedByCode);
    catalogSchemas.set(entry, schema);
    return schema;
}

function catalogSchema(modules: readonly SourceModule[], entry: SchemaEntry, namedByCode: boolean): CatalogSchema {
    switch (entry.kind) {
        case "componentSchema":
        case "resourceSchema": {
            const schema = entry.build();
            const source = sourceExportOf(modules, entry, `the ${schema.name} schema entry`), named = {source, name: schema.name, className: schema.ctor.name, namedByCode};
            if (entry.kind === "resourceSchema") return {...named, role: "resource", assetKinds: [], resourceFields: schema.fields};
            return {...named, role: "component", assetKinds: assetKindsOfFields(schema.fields)};
        }
        case "assetType":
            return {source: sourceExportOf(modules, entry, `the ${entry.type.name} asset type entry`), role: "assetType", name: entry.type.name, assetKinds: [], namedByCode};
        default:
            throw new Error(`the toolchain catalog takes component, resource and asset type entries, not ${entry.kind}`);
    }
}

function catalogPassList(list: readonly RenderPassCtor[]): CatalogPassList {
    const requiredTypes = new Set(list.flatMap(pass => RENDER_PASS_REQUIRED_TYPES[pass.renderPass]));
    return {source: sourceExportOf(PASS_LIST_MODULES, list, `the pass list of ${list.map(pass => pass.name).join(", ")}`), requiredTypes: [...requiredTypes]};
}

function catalogBackend(kind: RenderBackendKind): CatalogBackend {
    return {
        kind,
        hostSchemas: BACKEND_HOST_SCHEMAS[kind].map(entry => catalogSchemaOnce(BACKEND_SCHEMA_MODULES, entry, NAMED_BY_CODE)),
        passLists: BACKEND_PASS_LISTS[kind].map(catalogPassList),
    };
}

function catalogImageDecoder(decoder: ImageDecoderEntry): CatalogImageDecoder {
    return {source: sourceExportOf(IMAGE_DECODER_MODULES, decoder, `the ${decoder.extensions.join("/")} image decoder`), extensions: decoder.extensions};
}

export const ENGINE_CATALOG: readonly CatalogSchema[] = [
    ...ENGINE_SCHEMAS.map(entry => catalogSchemaOnce(ENGINE_SCHEMA_MODULES, entry, NAMED_BY_CODE)),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, RANDOM_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_BUTTON_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_TOGGLE_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_SLIDER_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_DROPDOWN_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_MODAL_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_TOOLTIP_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_LIST_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_TREE_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_MENU_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_VECTOR_FIELD_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_COLOR_FIELD_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_SPLIT_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_TABS_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_DOCK_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_FOLDOUT_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, ui.UI_PICKER_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, uiNotice.UI_TOAST_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, uiRichText.UI_RICH_TEXT_THEME_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, uiFont.UI_FONTS_SCHEMA_ENTRY, NAMED_BY_DATA_ONLY),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, coop.COOP_SETTINGS_SCHEMA_ENTRY, NAMED_BY_CODE),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, leaderboards.LEADERBOARD_SETTINGS_SCHEMA_ENTRY, NAMED_BY_CODE),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, players.PLAYER_SETTINGS_SCHEMA_ENTRY, NAMED_BY_CODE),
    catalogSchemaOnce(ENGINE_SCHEMA_MODULES, items.ITEM_KINDS_SCHEMA_ENTRY, NAMED_BY_CODE),
];

function engineSchemaNameOf(entry: SchemaEntry, listLabel: string): string {
    const schema = catalogSchemas.get(entry);
    if (schema === undefined || !ENGINE_CATALOG.includes(schema)) throw new Error(`${listLabel} is brought by a schema entry that ENGINE_SCHEMAS does not list`);
    return schema.name;
}

function engineCodeNameOf(code: CodeExport, listLabel: string): string {
    sourceExportOf(ENGINE_SCHEMA_MODULES, code, `${code.name}, which brings ${listLabel}`);
    return code.name;
}

function catalogSystemList(rule: SystemListRule): CatalogSystemList {
    const label = `the system list of ${rule.systems.map(system => system.name).join(", ")}`;
    const list: CatalogSystemList = {source: sourceExportOf(SYSTEM_LIST_MODULES, rule.systems, label), broughtBy: rule.broughtBy.map(entry => engineSchemaNameOf(entry, label))};
    const codeExports = rule.broughtByCode ?? [];
    const dataRules = rule.broughtByData ?? [];
    const withCode = codeExports.length === 0 ? list : {...list, broughtByCode: codeExports.map(code => engineCodeNameOf(code, label))};
    return dataRules.length === 0 ? withCode : {...withCode, broughtByData: dataRules};
}

const catalogSystemListsBySystems = new Map<readonly SystemCtor<System>[], CatalogSystemList>();
const engineSystemListsByClassName = new Map<string, CatalogSystemList[]>();
const NO_SYSTEM_LISTS: readonly CatalogSystemList[] = [];

function indexSystemList(rule: SystemListRule, list: CatalogSystemList): void {
    catalogSystemListsBySystems.set(rule.systems, list);
    for (const system of rule.systems) {
        const lists = engineSystemListsByClassName.get(system.name);
        if (lists === undefined) engineSystemListsByClassName.set(system.name, [list]);
        else if (!lists.includes(list)) lists.push(list);
    }
}

function assetValueNames(entry: SchemaEntry): readonly (readonly [assetType: string, valueName: string])[] {
    if (entry.kind === "assetType") return [[entry.type.name, entry.type.valueName]];
    if (entry.kind !== "resourceSchema") return [];
    const {name, ctor} = entry.build();
    return [[name, ctor.name]];
}

export const ENGINE_ASSET_VALUE_SOURCES: ReadonlyMap<string, SourceExport> = new Map(ENGINE_SCHEMAS.flatMap(entry =>
    assetValueNames(entry).map(([assetType, valueName]) => [assetType, namedSourceExport(ENGINE_SCHEMA_MODULES, valueName)] as const)));

export const ENGINE_SYSTEM_LISTS: readonly CatalogSystemList[] = SYSTEM_LIST_RULES.map(rule => {
    const list = catalogSystemList(rule);
    indexSystemList(rule, list);
    return list;
});

export function engineSystemListOf(systems: readonly SystemCtor<System>[]): CatalogSystemList | undefined {
    return catalogSystemListsBySystems.get(systems);
}

export function engineSystemListsContaining(className: string): readonly CatalogSystemList[] {
    return engineSystemListsByClassName.get(className) ?? NO_SYSTEM_LISTS;
}

function isConcreteSystemClass(value: unknown): boolean {
    return typeof value === "function" && value.prototype instanceof core.System && !ABSTRACT_ENGINE_SYSTEMS.has(value);
}

function engineSystemClasses(): ReadonlyMap<string, SourceExport> {
    const classes = new Map<string, {readonly source: SourceExport, readonly value: unknown}>();
    for (const module of ENGINE_SCHEMA_MODULES) {
        for (const [name, value] of Object.entries(module.exports)) {
            if (!isConcreteSystemClass(value)) continue;
            const known = classes.get(name);
            if (known === undefined) classes.set(name, {source: {entryPoint: module.entryPoint, name}, value});
            else if (known.value !== value) throw new Error(`engine entry points ${known.source.entryPoint} and ${module.entryPoint} export different system classes named ${name}; rename one so a project can name it in systems.include`);
        }
    }
    return new Map([...classes].map(([name, known]) => [name, known.source]));
}

export const ENGINE_SYSTEM_CLASSES: ReadonlyMap<string, SourceExport> = engineSystemClasses();

interface SystemGroupSource {
    systemGroup(): {readonly name: string} | undefined;
}

let engineSystemGroups: ReadonlyMap<string, string> | undefined;

function isSystemClass(value: unknown): value is typeof core.System {
    return value === core.System || (typeof value === "function" && value.prototype instanceof core.System);
}

function systemGroupNameOf(systemClass: typeof core.System): string {
    return ((systemClass.prototype as unknown as SystemGroupSource).systemGroup() ?? RootSystemGroup).name;
}

export function engineSystemGroupOf(className: string): string | undefined {
    engineSystemGroups ??= new Map(ENGINE_SCHEMA_MODULES.flatMap(module => Object.entries(module.exports)
        .filter((entry): entry is [string, typeof core.System] => isSystemClass(entry[1]))
        .map(([name, value]) => [name, systemGroupNameOf(value)] as const)));
    return engineSystemGroups.get(className);
}

const CODE_EXPORT_LABEL = "a code export that brings a schema";

function catalogCodeExports(rule: CodeExportRule): CatalogCodeExport[] {
    const brings = engineSchemaNameOf(rule.brings, CODE_EXPORT_LABEL);
    return rule.exports.map(value => ({source: sourceExportOf(ENGINE_SCHEMA_MODULES, value, CODE_EXPORT_LABEL), brings}));
}

export const ENGINE_CODE_EXPORTS: readonly CatalogCodeExport[] = CODE_EXPORT_RULES.flatMap(catalogCodeExports);

export const BACKEND_SCHEMA_CATALOG: readonly CatalogSchema[] = EVERY_BACKEND_SCHEMA.map(entry => catalogSchemaOnce(BACKEND_SCHEMA_MODULES, entry, NAMED_BY_CODE));

export const BACKEND_CATALOG: Readonly<Record<RenderBackendKind, CatalogBackend>> = {
    cells: catalogBackend("cells"),
    pixels: catalogBackend("pixels"),
    gpu: catalogBackend("gpu"),
};

export const ALL_CATALOG_SCHEMAS: readonly CatalogSchema[] = [...ENGINE_CATALOG, ...BACKEND_SCHEMA_CATALOG];

export const IMAGE_DECODER_CATALOG: readonly CatalogImageDecoder[] = BUILTIN_IMAGE_DECODERS.map(catalogImageDecoder);
