import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y} from "../math/mat4Layout";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";
import {LocalToWorld} from "../translation/localToWorld";
import {LocalToWorldSystem} from "../translation/localToWorldSystem";
import {TranslationSystemGroup} from "../translation/translationSystemGroup";
import {TileMap} from "./tileMap";

const MAP_ROWS = {read: {localToWorld: LocalToWorld}, write: {map: TileMap}};

export class TileMapSystem extends System {
    private readonly _maps = this.createEntityQuery([TileMap, LocalToWorld]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem];
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this._maps);
        this.world.ensureSystemExists(LocalToWorldSystem);
    }

    onUpdate(): void {
        this._maps.stream(MAP_ROWS).consumeSpans(({start, end, stores, cols}) => {
            for (let index = start; index < end; index++) {
                const map = stores.map!.get(index) as TileMap, matrix = index << MAT4_FLOATS_SHIFT;
                map.leftUnits = cols.localToWorld![matrix + MAT4_TRANSLATION_X];
                map.topUnits = cols.localToWorld![matrix + MAT4_TRANSLATION_Y];
            }
        });
    }
}
