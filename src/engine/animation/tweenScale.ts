import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Vec3} from "../math/types/vec";
import type {ReadonlyVec3} from "../math/types/vec";
import {LocalScale} from "../translation/localScale";
import {addComponentUnlessPending, startVectorTween, Tween} from "./tween";
import type {TweenStartOptions} from "./tween";

const IDENTITY_SCALE = 1;
const NO_START_OPTIONS: TweenStartOptions<ReadonlyVec3> = {};

export class TweenScale extends Tween {
    public readonly from: Vec3 = Vec3.alloc(IDENTITY_SCALE, IDENTITY_SCALE, IDENTITY_SCALE);
    public readonly to: Vec3 = Vec3.alloc(IDENTITY_SCALE, IDENTITY_SCALE, IDENTITY_SCALE);

    public setup(entity: Entity, writer: EntityWriteOptions): void {
        addComponentUnlessPending(writer, entity, new LocalScale());
    }

    public static start(writer: EntityWriteOptions, entity: Entity, to: ReadonlyVec3, durationMs: number, options: TweenStartOptions<ReadonlyVec3> = NO_START_OPTIONS): TweenScale {
        return startVectorTween(writer, entity, new TweenScale(), to, durationMs, options);
    }
}
