import * as tweenSchemas from "../animation/tweenSchemas";
import {EASE_CURVE_ASSET_TYPE_ENTRY} from "../animation/easeCurveAssetType";
import {FONT_FILE_ASSET_TYPE_ENTRY} from "../assets/fontFile";
import {TEXT_FILE_ASSET_TYPE_ENTRY} from "../assets/textFile";
import {FLY_CAMERA_SCHEMA_ENTRY, PAN_CAMERA_SCHEMA_ENTRY} from "../cameraControllers/schemas";
import {FRAME_LOOP_SETTINGS_SCHEMA_ENTRY} from "../core/schemas";
import {GAMEPAD_LAYOUTS_SCHEMA_ENTRY, GAMEPAD_SETTINGS_SCHEMA_ENTRY, INPUT_MAP_SCHEMA_ENTRY, TOUCH_CONTROLS_SCHEMA_ENTRY} from "../input/schemas";
import * as motionSchemas from "../motion/schemas";
import * as networkSchemas from "../network/schemas";
import {PARTICLE_EFFECT_SCHEMA_ENTRY, PARTICLE_EMITTER_SCHEMA_ENTRY} from "../particles/particleSchemas";
import {TILE_COLLIDER_SCHEMA_ENTRY, TILE_MAP_SCHEMA_ENTRY, TILE_SET_SCHEMA_ENTRY} from "../tileMaps/tileSchemas";
import {NETWORK_TILE_MAP_SCHEMA_ENTRY} from "../tileMaps/online/schemas";
import * as pathSchemas from "../pathfinding/pathSchemas";
import {ITEM_CONTAINER_SCHEMA_ENTRY, ITEM_KINDS_SCHEMA_ENTRY, SHOWN_ITEM_SCHEMA_ENTRY, SHOWN_WORN_ITEMS_SCHEMA_ENTRY, WORN_ITEMS_SCHEMA_ENTRY} from "../items/itemSchemas";
import {PLAYER_SETTINGS_SCHEMA_ENTRY} from "../players/schemas";
import * as physicsSchemas from "../physics/schemas";
import {SPRITE_IMAGE_ASSET_TYPE_ENTRY, SPRITE_SCHEMA_ENTRY} from "../rendering/2d/schemas";
import * as spriteAnimationSchemas from "../animation/spriteAnimationSchemas";
import * as lightingSchemas from "../rendering/3d/lighting/schemas";
import {FIELD_OF_VIEW_SCHEMA_ENTRY, MESH_ASSET_TYPE_ENTRY, MESH_RENDER_SETTINGS_SCHEMA_ENTRY, RENDER_MESH_SCHEMA_ENTRY} from "../rendering/3d/schemas";
import * as renderingSchemas from "../rendering/schemas";
import * as translationSchemas from "../translation/schemas";
import * as coopMenuSchemas from "../coop/menu/coopMenuSchemas";
import {SETTING_ROW_SCHEMA_ENTRY, SETTING_VALUE_SCHEMA_ENTRY} from "../gameSettings/settingSchemas";
import * as nameMenuSchemas from "../leaderboards/menu/nameMenuSchemas";
import * as uiSchemas from "../ui/schemas";
import {UI_AUDIO_PREVIEW_SCHEMA_ENTRY} from "../ui/audio/uiAudioPreviewSchema";
import {UI_CURVE_GRAPH_SCHEMA_ENTRY, UI_CURVE_GRAPH_STATE_SCHEMA_ENTRY} from "../ui/curve/uiCurveGraphSchema";
import {CONTROL_HINT_TEXT_SCHEMA_ENTRY} from "../ui/controlHint/controlHintTextSchema";
import {OPEN_GAME_MENU_SCHEMA_ENTRY} from "../ui/gameMenu/openGameMenuSchema";
import {QUIT_OFFER_SCHEMA_ENTRY} from "../ui/gameMenu/quitOfferSchema";
import {UI_GRID_SCHEMA_ENTRY} from "../ui/grid/uiGridSchema";
import {UI_LINES_SCHEMA_ENTRY} from "../ui/lines/uiLinesSchema";
import {UI_RICH_TEXT_LINK_PIECE_SCHEMA_ENTRY, UI_RICH_TEXT_LINK_SCHEMA_ENTRY, UI_RICH_TEXT_SCHEMA_ENTRY, UI_RICH_TEXT_STATE_SCHEMA_ENTRY} from "../ui/richText/uiRichTextSchema";
import {UI_CODE_AREA_SCHEMA_ENTRY, UI_CODE_AREA_STATE_SCHEMA_ENTRY} from "../ui/codeArea/uiCodeAreaSchema";
import {UI_TEXT_AREA_SCHEMA_ENTRY, UI_TEXT_AREA_STATE_SCHEMA_ENTRY} from "../ui/textArea/uiTextAreaSchema";
import {UI_TOAST_SCHEMA_ENTRY, UI_TOAST_STACK_SCHEMA_ENTRY} from "../ui/notice/uiToastSchema";
import {UI_SCREEN_FIT_SCHEMA_ENTRY} from "../ui/node/uiScreenFitSchema";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {registerSchemaEntries} from "./schemaEntries";
import type {SchemaEntry} from "./schemaEntries";
import {ACTIVE_SCENE_SCHEMA_ENTRY, NOT_SAVED_SCHEMA_ENTRY, PREFAB_ASSET_TYPE_ENTRY, PREFAB_INSTANCE_SCHEMA_ENTRY, SCENE_INSTANCE_SCHEMA_ENTRY} from "./schemas";
import {NAMED_PIECE_SCHEMA_ENTRY} from "./spawnedPieceSchema";
import * as audioSchemas from "../audio/schemas";

export {ENGINE_COMPONENT_CATEGORIES} from "./componentCategories";
export {SPRITE_PATTERN_COLOR_TYPE_NAME, spritePatternColorFieldType} from "../rendering/2d/schemas";

export const ENGINE_SCHEMAS: readonly SchemaEntry[] = [
    MESH_ASSET_TYPE_ENTRY,
    SPRITE_IMAGE_ASSET_TYPE_ENTRY,
    PREFAB_ASSET_TYPE_ENTRY,
    renderingSchemas.SHADER_ASSET_TYPE_ENTRY,
    translationSchemas.LOCAL_POSITION_SCHEMA_ENTRY,
    translationSchemas.LOCAL_ROTATION_SCHEMA_ENTRY,
    translationSchemas.LOCAL_SCALE_SCHEMA_ENTRY,
    translationSchemas.PARENT_SCHEMA_ENTRY,
    translationSchemas.EULER_ANGLES_SCHEMA_ENTRY,
    translationSchemas.INTERPOLATED_TRANSFORM_SCHEMA_ENTRY,
    renderingSchemas.CAMERA_SCHEMA_ENTRY,
    FIELD_OF_VIEW_SCHEMA_ENTRY,
    PAN_CAMERA_SCHEMA_ENTRY,
    FLY_CAMERA_SCHEMA_ENTRY,
    SPRITE_SCHEMA_ENTRY,
    spriteAnimationSchemas.SPRITE_ANIMATION_ASSET_TYPE_ENTRY,
    spriteAnimationSchemas.SPRITE_ANIMATOR_SCHEMA_ENTRY,
    RENDER_MESH_SCHEMA_ENTRY,
    renderingSchemas.TEXT_SPRITE_SCHEMA_ENTRY,
    renderingSchemas.RENDER_BOUNDS_OFFSET_SCHEMA_ENTRY,
    lightingSchemas.DIRECTIONAL_LIGHT_SCHEMA_ENTRY,
    lightingSchemas.POINT_LIGHT_SCHEMA_ENTRY,
    lightingSchemas.AMBIENT_LIGHT_SCHEMA_ENTRY,
    lightingSchemas.SPOT_LIGHT_SCHEMA_ENTRY,
    lightingSchemas.SPHERE_AREA_LIGHT_SCHEMA_ENTRY,
    lightingSchemas.TUBE_AREA_LIGHT_SCHEMA_ENTRY,
    lightingSchemas.RECT_AREA_LIGHT_SCHEMA_ENTRY,
    lightingSchemas.HEMISPHERE_LIGHT_SCHEMA_ENTRY,
    motionSchemas.VELOCITY_SCHEMA_ENTRY,
    motionSchemas.ANGULAR_VELOCITY_SCHEMA_ENTRY,
    motionSchemas.LIFETIME_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_POSITION_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_SCALE_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_ROTATION_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_SPRITE_TINT_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_SPRITE_OPACITY_SCHEMA_ENTRY,
    EASE_CURVE_ASSET_TYPE_ENTRY,
    PARTICLE_EFFECT_SCHEMA_ENTRY,
    PARTICLE_EMITTER_SCHEMA_ENTRY,
    TILE_SET_SCHEMA_ENTRY,
    TILE_MAP_SCHEMA_ENTRY,
    TILE_COLLIDER_SCHEMA_ENTRY,
    NETWORK_TILE_MAP_SCHEMA_ENTRY,
    pathSchemas.PATH_GRID_SCHEMA_ENTRY,
    pathSchemas.PATH_TILES_SCHEMA_ENTRY,
    pathSchemas.PATH_COLLIDERS_SCHEMA_ENTRY,
    pathSchemas.PATH_FOLLOWER_SCHEMA_ENTRY,
    TEXT_FILE_ASSET_TYPE_ENTRY,
    FONT_FILE_ASSET_TYPE_ENTRY,
    tweenSchemas.TWEEN_POSITION_CURVE_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_SCALE_CURVE_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_ROTATION_CURVE_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_SPRITE_TINT_CURVE_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_SPRITE_OPACITY_CURVE_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_UI_OFFSET_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_UI_IMAGE_OPACITY_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_UI_IMAGE_TINT_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_UI_OFFSET_CURVE_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_UI_IMAGE_OPACITY_CURVE_SCHEMA_ENTRY,
    tweenSchemas.TWEEN_UI_IMAGE_TINT_CURVE_SCHEMA_ENTRY,
    physicsSchemas.SPHERE_COLLIDER_SCHEMA_ENTRY,
    physicsSchemas.AABB_COLLIDER_SCHEMA_ENTRY,
    physicsSchemas.BOX_COLLIDER_SCHEMA_ENTRY,
    physicsSchemas.CAPSULE_COLLIDER_SCHEMA_ENTRY,
    physicsSchemas.PHYSICS_BODY_SCHEMA_ENTRY,
    physicsSchemas.TRIGGER_SCHEMA_ENTRY,
    physicsSchemas.SLEEPING_SCHEMA_ENTRY,
    physicsSchemas.PHYSICS_SETTINGS_SCHEMA_ENTRY,
    GAMEPAD_SETTINGS_SCHEMA_ENTRY,
    GAMEPAD_LAYOUTS_SCHEMA_ENTRY,
    TOUCH_CONTROLS_SCHEMA_ENTRY,
    uiSchemas.UI_SCALE_SCHEMA_ENTRY,
    uiSchemas.UI_SORT_ORDER_SCHEMA_ENTRY,
    uiSchemas.UI_BLOCKS_GAME_INPUT_SCHEMA_ENTRY,
    uiSchemas.UI_WHOLE_SCREEN_SCHEMA_ENTRY,
    uiSchemas.UI_BOX_SCHEMA_ENTRY,
    uiSchemas.UI_BUTTON_SCHEMA_ENTRY,
    uiSchemas.UI_TOGGLE_SCHEMA_ENTRY,
    uiSchemas.UI_SLIDER_SCHEMA_ENTRY,
    uiSchemas.UI_DROPDOWN_SCHEMA_ENTRY,
    uiSchemas.UI_LAYOUT_SCHEMA_ENTRY,
    uiSchemas.UI_SIZE_SCHEMA_ENTRY,
    uiSchemas.UI_OFFSET_SCHEMA_ENTRY,
    uiSchemas.UI_TEXT_SCHEMA_ENTRY,
    uiSchemas.UI_TEXT_FIELD_SCHEMA_ENTRY,
    uiSchemas.UI_NUMBER_FIELD_SCHEMA_ENTRY,
    uiSchemas.UI_VECTOR_FIELD_SCHEMA_ENTRY,
    uiSchemas.UI_VECTOR_FIELD_PART_SCHEMA_ENTRY,
    uiSchemas.UI_COLOR_FIELD_SCHEMA_ENTRY,
    uiSchemas.UI_IMAGE_SCHEMA_ENTRY,
    uiSchemas.UI_WORLD_VIEW_SCHEMA_ENTRY,
    uiSchemas.UI_SCROLL_SCHEMA_ENTRY,
    uiSchemas.UI_INTERACTABLE_SCHEMA_ENTRY,
    uiSchemas.UI_FOCUSABLE_SCHEMA_ENTRY,
    uiSchemas.UI_FOCUS_SCOPE_SCHEMA_ENTRY,
    uiSchemas.UI_POPUP_SCHEMA_ENTRY,
    uiSchemas.UI_MODAL_SCHEMA_ENTRY,
    uiSchemas.UI_TOOLTIP_SCHEMA_ENTRY,
    uiSchemas.UI_HIT_TEST_SCHEMA_ENTRY,
    uiSchemas.UI_LIST_SCHEMA_ENTRY,
    uiSchemas.UI_LIST_ROW_SCHEMA_ENTRY,
    uiSchemas.UI_LIST_SPACER_SCHEMA_ENTRY,
    uiSchemas.UI_TREE_VIEW_SCHEMA_ENTRY,
    uiSchemas.UI_DRAGGABLE_SCHEMA_ENTRY,
    uiSchemas.UI_DROP_TARGET_SCHEMA_ENTRY,
    uiSchemas.UI_MENU_SCHEMA_ENTRY,
    uiSchemas.UI_MENU_BAR_SCHEMA_ENTRY,
    uiSchemas.UI_SPLIT_SCHEMA_ENTRY,
    uiSchemas.UI_TABS_SCHEMA_ENTRY,
    uiSchemas.UI_DOCK_SCHEMA_ENTRY,
    uiSchemas.UI_FOLDOUT_SCHEMA_ENTRY,
    uiSchemas.UI_FOLDOUT_PART_SCHEMA_ENTRY,
    uiSchemas.UI_PICKER_SCHEMA_ENTRY,
    uiSchemas.UI_BIND_BUTTON_SCHEMA_ENTRY,
    CONTROL_HINT_TEXT_SCHEMA_ENTRY,
    OPEN_GAME_MENU_SCHEMA_ENTRY,
    QUIT_OFFER_SCHEMA_ENTRY,
    SETTING_ROW_SCHEMA_ENTRY,
    SETTING_VALUE_SCHEMA_ENTRY,
    coopMenuSchemas.COOP_MENU_PLACE_SCHEMA_ENTRY,
    coopMenuSchemas.COOP_MENU_PANEL_SCHEMA_ENTRY,
    coopMenuSchemas.COOP_MENU_TEXT_SCHEMA_ENTRY,
    coopMenuSchemas.COOP_MENU_ADDRESS_SCHEMA_ENTRY,
    coopMenuSchemas.COOP_MENU_BUTTON_SCHEMA_ENTRY,
    nameMenuSchemas.NAME_MENU_FIELD_SCHEMA_ENTRY,
    nameMenuSchemas.NAME_MENU_TEXT_SCHEMA_ENTRY,
    nameMenuSchemas.NAME_MENU_LETTERS_SCHEMA_ENTRY,
    nameMenuSchemas.NAME_MENU_BUTTON_SCHEMA_ENTRY,
    UI_GRID_SCHEMA_ENTRY,
    UI_LINES_SCHEMA_ENTRY,
    UI_AUDIO_PREVIEW_SCHEMA_ENTRY,
    UI_CURVE_GRAPH_SCHEMA_ENTRY,
    UI_CURVE_GRAPH_STATE_SCHEMA_ENTRY,
    UI_TEXT_AREA_SCHEMA_ENTRY,
    UI_TEXT_AREA_STATE_SCHEMA_ENTRY,
    UI_CODE_AREA_SCHEMA_ENTRY,
    UI_CODE_AREA_STATE_SCHEMA_ENTRY,
    UI_RICH_TEXT_SCHEMA_ENTRY,
    UI_RICH_TEXT_STATE_SCHEMA_ENTRY,
    UI_RICH_TEXT_LINK_SCHEMA_ENTRY,
    UI_RICH_TEXT_LINK_PIECE_SCHEMA_ENTRY,
    UI_TOAST_SCHEMA_ENTRY,
    UI_TOAST_STACK_SCHEMA_ENTRY,
    uiSchemas.UI_SHORTCUT_SCHEMA_ENTRY,
    uiSchemas.UI_DISPLAY_SETTINGS_SCHEMA_ENTRY,
    UI_SCREEN_FIT_SCHEMA_ENTRY,
    PREFAB_INSTANCE_SCHEMA_ENTRY,
    SCENE_INSTANCE_SCHEMA_ENTRY,
    NAMED_PIECE_SCHEMA_ENTRY,
    NOT_SAVED_SCHEMA_ENTRY,
    translationSchemas.LOCAL_TO_WORLD_SCHEMA_ENTRY,
    renderingSchemas.RENDER_BOUNDS_SCHEMA_ENTRY,
    translationSchemas.PARENT_TRANSFORM_SCHEMA_ENTRY,
    translationSchemas.CHILDREN_SCHEMA_ENTRY,
    translationSchemas.INTERPOLATED_TRANSFORM_SNAP_SCHEMA_ENTRY,
    renderingSchemas.WORLD_SPACE_RENDER_BOUNDS_SCHEMA_ENTRY,
    renderingSchemas.SCREEN_SIZE_SCHEMA_ENTRY,
    uiSchemas.UI_RECT_SCHEMA_ENTRY,
    uiSchemas.UI_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_TEXT_FIELD_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_DROPDOWN_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_LIST_SELECTION_SCHEMA_ENTRY,
    uiSchemas.UI_LIST_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_TREE_VIEW_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_TREE_VIEW_ROW_SCHEMA_ENTRY,
    uiSchemas.UI_TREE_RENAME_SCHEMA_ENTRY,
    uiSchemas.UI_MENU_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_MENU_ROW_SCHEMA_ENTRY,
    uiSchemas.UI_MENU_BAR_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_MENU_BAR_TITLE_SCHEMA_ENTRY,
    uiSchemas.UI_VECTOR_FIELD_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_COLOR_FIELD_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_COLOR_PICKER_SCHEMA_ENTRY,
    uiSchemas.UI_COLOR_PICKER_PART_SCHEMA_ENTRY,
    uiSchemas.UI_SPLIT_HANDLE_SCHEMA_ENTRY,
    uiSchemas.UI_SPLIT_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_TABS_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_TABS_PART_SCHEMA_ENTRY,
    uiSchemas.UI_DOCK_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_DOCK_PART_SCHEMA_ENTRY,
    uiSchemas.UI_FOLDOUT_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_PICKER_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_BIND_BUTTON_STATE_SCHEMA_ENTRY,
    uiSchemas.UI_PICKER_LIST_SCHEMA_ENTRY,
    motionSchemas.EXTERNALLY_MOVED_SCHEMA_ENTRY,
    motionSchemas.MOVED_OUTSIDE_PHYSICS_SCHEMA_ENTRY,
    motionSchemas.MOVED_BY_GAME_CODE_SCHEMA_ENTRY,
    FRAME_LOOP_SETTINGS_SCHEMA_ENTRY,
    MESH_RENDER_SETTINGS_SCHEMA_ENTRY,
    ACTIVE_SCENE_SCHEMA_ENTRY,
    INPUT_MAP_SCHEMA_ENTRY,
    audioSchemas.AUDIO_CLIP_ASSET_TYPE_ENTRY,
    audioSchemas.AUDIO_SOURCE_SCHEMA_ENTRY,
    audioSchemas.AUDIO_ONE_SHOT_SCHEMA_ENTRY,
    audioSchemas.AUDIO_LISTENER_SCHEMA_ENTRY,
    audioSchemas.AUDIO_MIXER_SCHEMA_ENTRY,
    networkSchemas.NETWORK_CONNECTION_SCHEMA_ENTRY,
    networkSchemas.NETWORK_SETTINGS_SCHEMA_ENTRY,
    PLAYER_SETTINGS_SCHEMA_ENTRY,
    ITEM_KINDS_SCHEMA_ENTRY,
    ITEM_CONTAINER_SCHEMA_ENTRY,
    SHOWN_ITEM_SCHEMA_ENTRY,
    WORN_ITEMS_SCHEMA_ENTRY,
    SHOWN_WORN_ITEMS_SCHEMA_ENTRY,
    networkSchemas.GHOST_SCHEMA_ENTRY,
    networkSchemas.NETWORK_ID_SCHEMA_ENTRY,
    networkSchemas.NETWORK_VIEWPOINT_SCHEMA_ENTRY,
    networkSchemas.GHOST_OWNER_SCHEMA_ENTRY,
    networkSchemas.GHOST_TELEPORT_SCHEMA_ENTRY,
    networkSchemas.LAG_COMPENSATED_SCHEMA_ENTRY,
    networkSchemas.ACTION_INPUT_SCHEMA_ENTRY,
    networkSchemas.INTERPOLATED_GHOST_SCHEMA_ENTRY,
    networkSchemas.PREDICTED_GHOST_SCHEMA_ENTRY,
];

export function registerEngineComponentSchemas(registry: ComponentSchemaRegistry): void {
    registerSchemaEntries(registry, ENGINE_SCHEMAS);
}
