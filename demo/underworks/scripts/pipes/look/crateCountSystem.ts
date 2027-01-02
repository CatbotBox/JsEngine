import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import {pixelTextImage, Sprite} from "@jsengine/engine/rendering/2d";
import {Parent} from "@jsengine/engine/translation";
import {JobLook} from "../../../generated/resources";
import {PipeWork} from "../pipeComponents";
import {CrateCount} from "./pipeLookComponents";

const COUNT_ROWS = {read: {parent: Parent}, write: {count: CrateCount, sprite: Sprite}};
const HIDDEN = 0;
const SHOWN = 1;
const EMPTY = 0;

export class CrateCountSystem extends System {
    private readonly _counts = this.createEntityQuery([CrateCount, Parent, Sprite]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(JobLook);
        this.requireAnyForUpdate(this._counts);
    }

    public onUpdate(): void {
        const {outlineRgb, textPixelsPerUnit, strikes} = this.world.resources.get(JobLook);
        this._counts.stream(COUNT_ROWS).consume(({parent, count, sprite}) => {
            const pieces = this.entityManager.getComponent<PipeWork>(parent.entity, PipeWork)?.pieces ?? EMPTY;
            if (pieces === count.shown) return Unchanged;
            count.shown = pieces;
            sprite.opacity = pieces === EMPTY ? HIDDEN : SHOWN;
            sprite.image = pixelTextImage(String(pieces), {color: strikes.good.gainRgb, outlineColor: outlineRgb, pixelsPerUnit: textPixelsPerUnit});
            return undefined;
        });
    }
}
