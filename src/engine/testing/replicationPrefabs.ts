import {FIRST_SCENE_ENTITY_ID, SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene/sceneDocument";
import type {SceneFieldValues} from "../scene/sceneDocument";
import {PREFAB_BEACON_LEVEL} from "./replicationComponents";

export const DRONE_PREFAB_PATH = "prefabs/drone.prefab.json";
export const ROCK_PREFAB_PATH = "prefabs/rock.prefab.json";
export const LANTERN_PREFAB_PATH = "prefabs/lantern.prefab.json";
export const PILOT_PREFAB_PATH = "prefabs/pilot.prefab.json";
export const SHIP_PREFAB_PATH = "prefabs/ship.prefab.json";
export const BULLET_PREFAB_PATH = "prefabs/bullet.prefab.json";
export const HOPPER_PREFAB_PATH = "prefabs/hopper.prefab.json";
export const TARGET_PREFAB_PATH = "prefabs/target.prefab.json";
export const BULLET_UNITS_PER_SECOND = 30;
export const LANTERN_UNLIT_INDEX = 1;
export const LANTERN_FLAME_INDEX = 2;

const LANTERN_UNLIT_SCENE_ID = 2;
const LANTERN_FLAME_SCENE_ID = 3;
export const PREFAB_BEACON_GLOW = 0.5;

const GHOST_FIELDS: SceneFieldValues = {mode: "Interpolated"};
const OWNER_PREDICTED_GHOST_FIELDS: SceneFieldValues = {mode: "OwnerPredicted"};
const ORIGIN = [0, 0, 0];

function prefabText(name: string, components: Record<string, SceneFieldValues>): string {
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [{id: FIRST_SCENE_ENTITY_ID, name, enabled: true, components}],
    });
}

function lanternPrefabText(): string {
    const child = {LocalPosition: {xyz: ORIGIN}, LocalToWorld: {}, Parent: {entity: FIRST_SCENE_ENTITY_ID}};
    return JSON.stringify({
        format: SCENE_DOCUMENT_FORMAT,
        version: SCENE_DOCUMENT_VERSION,
        entities: [
            {id: FIRST_SCENE_ENTITY_ID, name: "Lantern", enabled: true, components: {Ghost: GHOST_FIELDS, LocalPosition: {xyz: ORIGIN}, LocalToWorld: {}}},
            {id: LANTERN_UNLIT_SCENE_ID, name: "Unlit", enabled: false, components: child},
            {id: LANTERN_FLAME_SCENE_ID, name: "Flame", enabled: true, components: child},
        ],
    });
}

export function replicationProjectFiles(): Record<string, string> {
    return {
        [DRONE_PREFAB_PATH]: prefabText("Drone", {
            Ghost: GHOST_FIELDS,
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
            Beacon: {level: PREFAB_BEACON_LEVEL, glow: PREFAB_BEACON_GLOW},
        }),
        [ROCK_PREFAB_PATH]: prefabText("Rock", {Ghost: GHOST_FIELDS, LocalPosition: {xyz: ORIGIN}, LocalToWorld: {}}),
        [HOPPER_PREFAB_PATH]: prefabText("Hopper", {Ghost: GHOST_FIELDS, GhostTeleport: {}, LocalPosition: {xyz: ORIGIN}, LocalToWorld: {}}),
        [TARGET_PREFAB_PATH]: prefabText("Target", {
            Ghost: GHOST_FIELDS,
            GhostOwner: {},
            GhostTeleport: {},
            LagCompensated: {},
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
        }),
        [LANTERN_PREFAB_PATH]: lanternPrefabText(),
        [PILOT_PREFAB_PATH]: prefabText("Pilot", {
            Ghost: GHOST_FIELDS,
            GhostOwner: {},
            ActionInput: {},
            Aim: {},
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
        }),
        [SHIP_PREFAB_PATH]: prefabText("Ship", {
            Ghost: OWNER_PREDICTED_GHOST_FIELDS,
            GhostOwner: {},
            ActionInput: {},
            Aim: {},
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
        }),
        [BULLET_PREFAB_PATH]: prefabText("Bullet", {
            Ghost: OWNER_PREDICTED_GHOST_FIELDS,
            GhostOwner: {},
            LocalPosition: {xyz: ORIGIN},
            LocalToWorld: {},
            Velocity: {xUnitsPerSecond: BULLET_UNITS_PER_SECOND, yUnitsPerSecond: 0, zUnitsPerSecond: 0},
        }),
    };
}
