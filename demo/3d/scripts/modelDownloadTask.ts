import type {PrefabAsset} from "@jsengine/engine/scene";
import {TaskComponent} from "@jsengine/engine/tasks";
import type {TaskContext} from "@jsengine/engine/tasks";
import type {Demo3dModelFiles} from "./modelCatalog";

export const MAX_MODEL_DOWNLOADS = 3;

const NO_BYTES = 0;
const NO_QUEUED_SPAWNS = 0;

export interface ModelDownloadProgress {
    readonly loadedBytes: number;
    readonly totalBytes: number;
}

const NOTHING_LOADED: ModelDownloadProgress = {loadedBytes: NO_BYTES, totalBytes: NO_BYTES};

export class ModelDownloadTask extends TaskComponent<ModelDownloadProgress> {
    public queuedSpawns = NO_QUEUED_SPAWNS;

    public constructor(private readonly files: Demo3dModelFiles, public readonly prefab: PrefabAsset) {
        super();
    }

    public get progress(): ModelDownloadProgress {
        return this.result ?? NOTHING_LOADED;
    }

    public async run(context: TaskContext<ModelDownloadProgress>): Promise<ModelDownloadProgress> {
        let latest = NOTHING_LOADED;
        await this.files.fetch(this.prefab, (loadedBytes, totalBytes) => {
            latest = {loadedBytes, totalBytes};
            context.publish(latest);
        });
        return latest;
    }
}
