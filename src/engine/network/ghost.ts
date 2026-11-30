import {Component} from "../core/component";
import type {PrefabSourcePathReceiver} from "../scene/prefabSpawner";

export const GhostMode = {
    Interpolated: 0,
} as const;

export type GhostMode = typeof GhostMode[keyof typeof GhostMode];

export const NO_PREFAB_SOURCE_PATH = "";

export class Ghost extends Component implements PrefabSourcePathReceiver {
    public static readonly receivesPrefabSourcePath = true;

    public mode: GhostMode = GhostMode.Interpolated;
    public prefabSourcePath = NO_PREFAB_SOURCE_PATH;
}
