import type {ProjectEntry} from "../project/projectFileSystem";
import {makeThumbnail, ThumbnailCache} from "./projectThumbnails";
import type {Thumbnail} from "./projectThumbnails";
import {errorText} from "../../engine/debugging/errorText";

export class ProjectThumbnailQueue {
    private readonly cache = new ThumbnailCache<Thumbnail>();
    private queue: Promise<unknown> = Promise.resolve();

    public constructor(private readonly read: (path: string) => Promise<Uint8Array>) {
    }

    public peek(entry: ProjectEntry): Thumbnail | undefined {
        return this.cache.peek(entry);
    }

    public request(entry: ProjectEntry): Promise<Thumbnail> {
        return this.cache.get(entry, () => this.queued(entry));
    }

    private queued(entry: ProjectEntry): Promise<Thumbnail> {
        const made = this.queue.then(() => makeThumbnail(entry, this.read))
            .catch((error: unknown): Thumbnail => ({kind: "icon", reason: errorText(error)}));
        this.queue = made;
        return made;
    }
}
