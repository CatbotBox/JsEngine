import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {pixelTextImage, Sprite} from "@jsengine/engine/rendering/2d";
import {Parent} from "@jsengine/engine/translation";
import {JobLook, JobsConfig} from "../../../generated/resources";
import {NameTag} from "../../diggers/diggerComponents";
import {NameTagSystem} from "../../diggers/nameTagSystem";
import {Worker} from "../jobComponents";
import {jobOf} from "../jobList";
import {JobTag} from "./lookComponents";

const NAME_ROWS = {read: {parent: Parent, sprite: Sprite}};
const TAG_ROWS = {read: {parent: Parent}, write: {tag: JobTag, sprite: Sprite}};
const HIDDEN = 0;

export class JobTagSystem extends System {
    private readonly _tags = this.createEntityQuery([JobTag, Parent, Sprite]);
    private readonly _names = this.createEntityQuery([NameTag, Parent, Sprite]);
    private readonly _opacityOf = new Map<Entity, number>();

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [NameTagSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobsConfig);
        this.requireResourceForUpdate(JobLook);
        this.requireAnyForUpdate(this._tags);
    }

    public onUpdate(): void {
        const config = this.world.resources.get(JobsConfig), {outlineRgb, tagPixelsPerUnit} = this.world.resources.get(JobLook);
        this._opacityOf.clear();
        this._names.stream(NAME_ROWS).consume(({parent, sprite}) => void this._opacityOf.set(parent.entity, sprite.opacity));
        this._tags.stream(TAG_ROWS).consume(({parent, tag, sprite}) => {
            const number = this.entityManager.getComponent<Worker>(parent.entity, Worker)?.job;
            if (number === undefined) return Unchanged;
            const job = jobOf(config, number), opacity = job === undefined ? HIDDEN : this._opacityOf.get(parent.entity) ?? HIDDEN;
            if (tag.shownJob === number && sprite.opacity === opacity) return Unchanged;
            if (tag.shownJob !== number && job !== undefined) sprite.image = pixelTextImage(job.name, {color: job.rgb, outlineColor: outlineRgb, pixelsPerUnit: tagPixelsPerUnit});
            tag.shownJob = number;
            sprite.opacity = opacity;
            return undefined;
        });
    }
}
