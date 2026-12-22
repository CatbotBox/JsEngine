import {Resource} from "../core";
import type {LoadedScene, PreparedScene, SceneHandle, SceneLoadRequest, SceneManager} from "./sceneManager";

export class SceneLoader extends Resource {
    public constructor(private readonly scenes: SceneManager) {
        super();
        if (scenes === undefined) throw new Error("SceneLoader comes from a SceneManager, which inserts it into its world; it cannot be created on its own");
    }

    public load(path: string, request?: SceneLoadRequest): Promise<SceneHandle> {
        return this.scenes.load(path, request);
    }

    public prepare(path: string, signalOrNone?: AbortSignal): Promise<PreparedScene> {
        return this.scenes.prepare(path, signalOrNone);
    }

    public loadPrepared(prepared: PreparedScene, request?: SceneLoadRequest): LoadedScene {
        return this.scenes.loadPrepared(prepared, request);
    }

    public active(): SceneHandle | undefined {
        return this.scenes.active();
    }
}
