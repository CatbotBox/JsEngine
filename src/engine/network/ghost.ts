import {Component} from "../core/component";
import type {PrefabSourcePathReceiver} from "../scene/prefabSpawner";

export const GhostMode = {
    Interpolated: 0,
    OwnerPredicted: 1,
} as const;

export type GhostMode = typeof GhostMode[keyof typeof GhostMode];

export const NO_PREFAB_SOURCE_PATH = "";
export const DEFAULT_GHOST_IMPORTANCE = 1;
export const NO_GHOST_SPAWN_TICK = -1;
export const NO_GHOST_SPAWN_ORDINAL = -1;
export const FIRST_GHOST_SPAWN_ORDINAL = 0;

export class Ghost extends Component implements PrefabSourcePathReceiver {
    public static readonly receivesPrefabSourcePath = true;

    public mode: GhostMode = GhostMode.Interpolated;
    public importance = DEFAULT_GHOST_IMPORTANCE;
    public alwaysRelevant = false;
    public prefabSourcePath = NO_PREFAB_SOURCE_PATH;
    public spawnTick = NO_GHOST_SPAWN_TICK;
}
