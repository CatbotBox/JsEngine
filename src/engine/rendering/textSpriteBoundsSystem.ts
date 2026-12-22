import {System, Unchanged} from "../core";
import {RenderBounds} from "./renderBounds";
import {RenderingSystemGroup} from "./renderingSystemGroup";
import {LocalToWorld} from "../translation";
import {TextSprite} from "./textSprite";
import {WorldSpaceRenderBoundsComputeSystem} from "./worldSpaceRenderBoundsComputeSystem";
import {writeFlatBounds} from "./flatBounds";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "./screenUnits";
import {TransformInterpolationBlendSystem} from "./transformInterpolationBlendSystem";
import type {SystemCtor} from "../core/system";

export class TextSpriteBoundsSystem extends System {
    private _query = this.createEntityQuery([LocalToWorld, TextSprite, RenderBounds]);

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
            read: {image: TextSprite},
            write: {bounds: RenderBounds},
        }, {
            filterLastUpdated: this.lastUpdateStamp,
            structuralFilter: "additions",
            filterBlackList: [RenderBounds]
        }).consumeSpans(({start, end, cols, stores}) => {
            const rb = cols.bounds!;
            const images = stores.image!;

            let wrote = false;
            for (let i = start; i < end; i++) {
                const image = images.get(i) as TextSprite;
                if (writeFlatBounds(rb, i, image.sizeX, image.sizeY * SCREEN_UNIT_HEIGHT_PER_WIDTH)) wrote = true;
            }
            return wrote ? undefined : Unchanged;
        })
    }

}