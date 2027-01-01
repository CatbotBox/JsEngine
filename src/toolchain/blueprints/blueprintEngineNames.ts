import {AUDIO_CLIP_ASSET_TYPE_NAME} from "../../engine/audio/audioClip";
import {EASE_CURVE_ASSET_TYPE_NAME} from "../../engine/animation/easeCurveAssetType";
import type {BlueprintAssetType} from "../../engine/blueprints/blueprintValues";
import {PREFAB_ASSET_TYPE_NAME} from "../../engine/scene/fieldSchema";
import {ENGINE_IMPORT_PREFIX} from "../projectLayout";
import type {BlueprintImport} from "./blueprintCatalog";

const ENGINE_ANIMATION = `${ENGINE_IMPORT_PREFIX}engine/animation`;
const ENGINE_AUDIO = `${ENGINE_IMPORT_PREFIX}engine/audio`;
const ENGINE_AUDIO_MUSIC = `${ENGINE_IMPORT_PREFIX}engine/audio/music`;
const ENGINE_BLUEPRINTS = `${ENGINE_IMPORT_PREFIX}engine/blueprints`;
const ENGINE_CORE = `${ENGINE_IMPORT_PREFIX}engine/core`;
const ENGINE_INPUT = `${ENGINE_IMPORT_PREFIX}engine/input`;
const ENGINE_MATH = `${ENGINE_IMPORT_PREFIX}engine/math`;
const ENGINE_NETWORK = `${ENGINE_IMPORT_PREFIX}engine/network`;
const ENGINE_PHYSICS = `${ENGINE_IMPORT_PREFIX}engine/physics`;
const ENGINE_RENDERING = `${ENGINE_IMPORT_PREFIX}engine/rendering`;
const ENGINE_SCENE = `${ENGINE_IMPORT_PREFIX}engine/scene`;
const ENGINE_TASKS = `${ENGINE_IMPORT_PREFIX}engine/tasks`;
const ENGINE_TRANSLATION = `${ENGINE_IMPORT_PREFIX}engine/translation`;
const ENGINE_UI = `${ENGINE_IMPORT_PREFIX}engine/ui`;

function engineName(module: string, name: string): BlueprintImport {
    return {module, name};
}

export const COMPONENT_CLASS = engineName(ENGINE_CORE, "Component");
export const SYSTEM_CLASS = engineName(ENGINE_CORE, "System");
export const SYSTEM_CTOR_TYPE = engineName(ENGINE_CORE, "SystemCtor");
export const BEFORE_TRANSLATION_GROUP = engineName(ENGINE_CORE, "BeforeTranslationSystemGroup");
export const UNCHANGED = engineName(ENGINE_CORE, "Unchanged");
export const INCLUDING_DISABLED = engineName(ENGINE_CORE, "INCLUDING_DISABLED");
export const ENTITIES_INCLUDING_DISABLED = engineName(ENGINE_CORE, "ENTITIES_INCLUDING_DISABLED");
export const COMMAND_BUFFER_OF = engineName(ENGINE_CORE, "commandBufferOf");
export const NETWORK_ROLES = engineName(ENGINE_CORE, "NetworkRoles");
export const WORLD_TYPE = engineName(ENGINE_CORE, "World");
export const ENTITY_TYPE = engineName(ENGINE_CORE, "Entity");
export const NULL_ENTITY = engineName(ENGINE_CORE, "NULL_ENTITY");
export const RESOURCE_CLASS = engineName(ENGINE_CORE, "Resource");
export const COMPONENT_LOOKUP = engineName(ENGINE_CORE, "ComponentLookup");
export const WORLD_QUERIES = engineName(ENGINE_CORE, "WorldQueries");
export const TRY_GET_COMPONENT_FOR_WRITE = engineName(ENGINE_CORE, "tryGetComponentForWrite");
export const INPUT_RESOURCE = engineName(ENGINE_INPUT, "Input");
export const ACTION_AXIS = engineName(ENGINE_INPUT, "actionAxis");
export const INPUT_ACTION_TYPE = engineName(ENGINE_INPUT, "InputAction");
export const RESOLVED_INPUT_ACTIONS_TYPE = engineName(ENGINE_INPUT, "ResolvedInputActions");
export const RESOLVE_INPUT_ACTIONS = engineName(ENGINE_INPUT, "resolveInputActions");
export const ACTION_STEP_WITHOUT_KEY_DOWN = engineName(ENGINE_INPUT, "actionStepWithoutKeyDown");
export const PREDICTED_SIMULATION_GROUP = engineName(ENGINE_NETWORK, "PredictedSimulationGroup");
export const INTERPOLATED_GHOST = engineName(ENGINE_NETWORK, "InterpolatedGhost");
export const PREDICTION_TICK = engineName(ENGINE_NETWORK, "PredictionTick");
export const GHOST = engineName(ENGINE_NETWORK, "Ghost");
export const ACTION_INPUT = engineName(ENGINE_NETWORK, "ActionInput");
export const READONLY_ACTION_INPUT_TYPE = engineName(ENGINE_NETWORK, "ReadonlyActionInput");
export const SPAWN_GHOST_OWNED_LIKE = engineName(ENGINE_NETWORK, "spawnGhostOwnedLike");
export const RANDOM_RESOURCE = engineName(ENGINE_MATH, "Random");
export const DISTANCE_BETWEEN = engineName(ENGINE_MATH, "distanceBetween");
export const MS_PER_SECOND = engineName(ENGINE_MATH, "MS_PER_SECOND");
export const VEC = engineName(ENGINE_MATH, "Vec");
export const VEC2 = engineName(ENGINE_MATH, "Vec2");
export const VEC3 = engineName(ENGINE_MATH, "Vec3");
export const READONLY_VEC_TYPE = engineName(ENGINE_MATH, "ReadonlyVec");
export const VEC4 = engineName(ENGINE_MATH, "Vec4");
export const QUATERNIONS = engineName(ENGINE_MATH, "Quaternions");
export const CONTACT_EVENTS = engineName(ENGINE_PHYSICS, "ContactEvents");
export const READONLY_CONTACT_LIST_TYPE = engineName(ENGINE_PHYSICS, "ReadonlyContactList");
export const PHYSICS_CASTS = engineName(ENGINE_PHYSICS, "PhysicsCasts");
export const TWEEN_POSITION = engineName(ENGINE_ANIMATION, "TweenPosition");
export const TWEEN_ROTATION = engineName(ENGINE_ANIMATION, "TweenRotation");
export const TWEEN_SCALE = engineName(ENGINE_ANIMATION, "TweenScale");
export const COLOR = engineName(ENGINE_RENDERING, "Color");
export const TWEEN_SPRITE_TINT = engineName(ENGINE_ANIMATION, "TweenSpriteTint");
export const TWEEN_SPRITE_OPACITY = engineName(ENGINE_ANIMATION, "TweenSpriteOpacity");
export const TWEEN_UI_OFFSET = engineName(ENGINE_ANIMATION, "TweenUiOffset");
export const AUDIO_ONE_SHOT = engineName(ENGINE_AUDIO, "AudioOneShot");
export const MUSIC_PLAYER = engineName(ENGINE_AUDIO_MUSIC, "MusicPlayer");
export const START_SCENE_LOAD = engineName(ENGINE_SCENE, "startSceneLoad");
export const WORLD_TASK_ENTITY_OF = engineName(ENGINE_TASKS, "worldTaskEntityOf");
export const UI_EVENTS = engineName(ENGINE_UI, "UiEvents");
export const UI_EVENT_TYPE = engineName(ENGINE_UI, "UiEvent");
export const COMPONENT_SCHEMA = engineName(ENGINE_SCENE, "componentSchema");
export const PREFAB_SPAWNER = engineName(ENGINE_SCENE, "PrefabSpawner");
export const REQUIRE_PREFAB = engineName(ENGINE_SCENE, "requirePrefab");
export const LOCAL_POSITION = engineName(ENGINE_TRANSLATION, "LocalPosition");
export const PARENT = engineName(ENGINE_TRANSLATION, "Parent");
export const ACTION_HELD_OF = engineName(ENGINE_BLUEPRINTS, "actionHeldOf");
export const ACTION_VALUE_OF = engineName(ENGINE_BLUEPRINTS, "actionValueOf");
export const ACTION_AXIS_OF = engineName(ENGINE_BLUEPRINTS, "actionAxisOf");
export const RANDOM_NUMBER_IN = engineName(ENGINE_BLUEPRINTS, "randomNumberIn");
export const RANDOM_INTEGER_IN = engineName(ENGINE_BLUEPRINTS, "randomIntegerIn");
export const VALUE_CHANGE = engineName(ENGINE_BLUEPRINTS, "ValueChange");
export const VEC_CHANGE = engineName(ENGINE_BLUEPRINTS, "VecChange");
export const PREDICTED_RANDOM_FRACTION = engineName(ENGINE_BLUEPRINTS, "predictedRandomFraction");
export const BLUEPRINT_GRAPH_TRACE = engineName(ENGINE_BLUEPRINTS, "blueprintGraphTrace");
export const BLUEPRINT_TRACE_GRAPH_TYPE = engineName(ENGINE_BLUEPRINTS, "BlueprintTraceGraph");
export const TRACE_NODE = engineName(ENGINE_BLUEPRINTS, "traceNode");
export const TRACE_VALUE = engineName(ENGINE_BLUEPRINTS, "traceValue");
export const TRACE_ENTER = engineName(ENGINE_BLUEPRINTS, "traceEnter");
export const TRACE_PURE = engineName(ENGINE_BLUEPRINTS, "tracePure");
export const ENTER_TRACED_FUNCTION = engineName(ENGINE_BLUEPRINTS, "enterTracedFunction");
export const LEAVE_TRACED_FUNCTION = engineName(ENGINE_BLUEPRINTS, "leaveTracedFunction");
export const RETURN_FROM_TRACED_FUNCTION = engineName(ENGINE_BLUEPRINTS, "returnFromTracedFunction");
export const TRACED_ROWS_OF = engineName(ENGINE_BLUEPRINTS, "tracedRows");
export const TRACED_ROWS = engineName(ENGINE_BLUEPRINTS, "TRACED_ROWS");
export const ENTITY_ONLY_ROWS = engineName(ENGINE_BLUEPRINTS, "ENTITY_ONLY_ROWS");
export const ASSET_VALUE_TYPES: Readonly<Record<BlueprintAssetType, BlueprintImport>> = {
    [PREFAB_ASSET_TYPE_NAME]: engineName(ENGINE_SCENE, "PrefabAsset"),
    [AUDIO_CLIP_ASSET_TYPE_NAME]: engineName(ENGINE_AUDIO, "AudioClip"),
    [EASE_CURVE_ASSET_TYPE_NAME]: engineName(ENGINE_ANIMATION, "EaseCurve"),
};

export function engineEntryPointModule(entryPoint: string): string {
    return `${ENGINE_IMPORT_PREFIX}${entryPoint}`;
}
