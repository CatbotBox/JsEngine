import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import type {ProjectAssetFiles} from "../project/assetFiles";
import {TaskComponent} from "../tasks/taskComponent";
import type {AudioClip} from "./audioClip";

export type ClipFetchRemovedListener = (task: AudioClipFetchTask) => void;

export class AudioClipFetchTask extends TaskComponent<Uint8Array> {
    public constructor(private readonly files: ProjectAssetFiles, public readonly clip: AudioClip, private readonly onRemovedFromEntity: ClipFetchRemovedListener) {
        super();
    }

    public async run(): Promise<Uint8Array> {
        await this.files.ensureLoaded([this.clip.sourcePath]);
        return this.clip.readBytes();
    }

    static override onRemoved(world: World, entity: Entity, component: AudioClipFetchTask): void {
        super.onRemoved(world, entity, component);
        component.onRemovedFromEntity(component);
    }
}
