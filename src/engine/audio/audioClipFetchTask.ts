import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import {TaskComponent} from "../tasks/taskComponent";
import type {AudioClip, AudioClipFetcher} from "./audioClip";

export type ClipFetchRemovedListener = (task: AudioClipFetchTask) => void;

export class AudioClipFetchTask extends TaskComponent<Uint8Array> {
    public constructor(private readonly fetch: AudioClipFetcher, public readonly clip: AudioClip, private readonly onRemovedFromEntity: ClipFetchRemovedListener) {
        super();
    }

    public run(): Promise<Uint8Array> {
        return this.fetch();
    }

    static override onRemoved(world: World, entity: Entity, component: AudioClipFetchTask): void {
        super.onRemoved(world, entity, component);
        component.onRemovedFromEntity(component);
    }
}
