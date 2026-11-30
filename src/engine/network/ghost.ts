import {Component} from "../core/component";
import type {PrefabSourcePathReceiver} from "../scene/prefabSpawner";

export const GhostMode = {
    Interpolated: 0,
} as const;

export type GhostMode = typeof GhostMode[keyof typeof GhostMode];

export const NO_PREFAB_SOURCE_PATH = "";
export const DEFAULT_GHOST_IMPORTANCE = 1;

export class Ghost extends Component implements PrefabSourcePathReceiver {
    public static readonly receivesPrefabSourcePath = true;

    public mode: GhostMode = GhostMode.Interpolated;
    public importance = DEFAULT_GHOST_IMPORTANCE;
    public alwaysRelevant = false;
    public prefabSourcePath = NO_PREFAB_SOURCE_PATH;
}
