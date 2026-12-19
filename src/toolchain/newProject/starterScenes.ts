import {entityTemplateComponents, ENTITY_TEMPLATE_NAMES} from "../../editor/model/entityTemplates";
import type {CameraProjection, EntityTemplate} from "../../editor/model/entityTemplates";
import {FIRST_SCENE_ENTITY_ID, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText} from "../../engine/scene/sceneDocument";
import type {SceneDocument, SceneEntityRecord, SceneFieldValues} from "../../engine/scene/sceneDocument";
import {PLAYER_MOVEMENT_SCRIPT_NAME, SPIN_SCRIPT_NAME} from "./starterScripts";

export const STARTER_PLAYER_NAME = "Player";
export const STARTER_CUBE_NAME = "Cube";

const LOCAL_POSITION = "LocalPosition";
const LOCAL_TO_WORLD = "LocalToWorld";
const ORIGIN = [0, 0, 0];
const ENABLED = true;
type EntityComponents = SceneEntityRecord["components"];

const NO_EXTRA_COMPONENTS: EntityComponents = {};
const CREATED_ENTITY_DEFAULTS: EntityComponents = {[LOCAL_POSITION]: {xyz: [...ORIGIN]}, [LOCAL_TO_WORLD]: {}};
const DEFAULT_SETTINGS: SceneFieldValues = {};
const SPRITE_PASS_SETTINGS: readonly string[] = ["SpriteCellPassSettings", "SpritePixelPassSettings"];
const MESH_PASS_SETTINGS: readonly string[] = ["MeshCellPassSettings", "MeshPixelPassSettings"];

interface StarterEntity {
    readonly template: EntityTemplate;
    readonly name?: string;
    readonly extraComponents: EntityComponents;
}

function passSettingsResources(passSettings: readonly string[]): Pick<SceneDocument, "resources"> {
    if (passSettings.length === 0) return {};
    return {resources: Object.fromEntries(passSettings.map(typeName => [typeName, {...DEFAULT_SETTINGS}]))};
}

function sceneText(projection: CameraProjection, passSettings: readonly string[], entities: readonly StarterEntity[]): string {
    const records = entities.map((entity, index): SceneEntityRecord => ({
        id: FIRST_SCENE_ENTITY_ID + index,
        name: entity.name ?? ENTITY_TEMPLATE_NAMES[entity.template],
        enabled: ENABLED,
        components: {...CREATED_ENTITY_DEFAULTS, ...entityTemplateComponents(entity.template, projection), ...entity.extraComponents},
    }));
    return sceneDocumentText({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: records, ...passSettingsResources(passSettings)});
}

const CAMERA: StarterEntity = {template: "camera", extraComponents: NO_EXTRA_COMPONENTS};

export function emptySceneText(): string {
    return sceneText("orthographic", SPRITE_PASS_SETTINGS, [CAMERA]);
}

export function spriteSceneText(): string {
    return sceneText("orthographic", SPRITE_PASS_SETTINGS, [
        CAMERA,
        {template: "sprite", name: STARTER_PLAYER_NAME, extraComponents: {[PLAYER_MOVEMENT_SCRIPT_NAME]: {}}},
    ]);
}

export function meshSceneText(): string {
    return sceneText("perspective", MESH_PASS_SETTINGS, [
        CAMERA,
        {template: "directionalLight", extraComponents: NO_EXTRA_COMPONENTS},
        {template: "mesh", name: STARTER_CUBE_NAME, extraComponents: {[SPIN_SCRIPT_NAME]: {}}},
    ]);
}
