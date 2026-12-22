import {System, Unchanged} from "../../core";
import {RenderBounds} from "../renderBounds";
import {RenderingSystemGroup} from "../renderingSystemGroup";
import {LocalToWorld} from "../../translation";
import {Sprite} from "./sprite";
import {WorldSpaceRenderBoundsComputeSystem} from "../worldSpaceRenderBoundsComputeSystem";
import {writeFlatBounds} from "../flatBounds";
import {TransformInterpolationBlendSystem} from "../transformInterpolationBlendSystem";
import type {SystemCtor} from "../../core/system";

export class SpriteBoundsSystem extends System {
    private _query = this.createEntityQuery([LocalToWorld, Sprite, RenderBounds]);

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TransformInterpolationBlendSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [WorldSpaceRenderBoundsComputeSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._query);
        this.world.ensureSystemExists(WorldSpaceRenderBoundsComputeSystem);
    }

    onUpdate() {
        this._query.stream({
            read: {sprite: Sprite},
            write: {bounds: RenderBounds},
        }, {
            filterLastUpdated: this.lastUpdateStamp,
            structuralFilter: "additions",
            filterBlackList: [RenderBounds]
        }).consumeSpans(({start, end, cols, stores}) => {
            const rb = cols.bounds!;
            const sprites = stores.sprite!;

            let wrote = false;
            for (let i = start; i < end; i++) {
                const image = (sprites.get(i) as Sprite).image;
                if (writeFlatBounds(rb, i, image?.widthUnits ?? 0, image?.heightUnits ?? 0)) wrote = true;
            }
            return wrote ? undefined : Unchanged;
        })
    }
}
