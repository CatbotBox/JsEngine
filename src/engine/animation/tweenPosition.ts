import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Vec3} from "../math/types/vec";
import type {ReadonlyVec3} from "../math/types/vec";
import {LocalPosition} from "../translation/localPosition";
import {addComponentUnlessPending, startVectorTween, Tween} from "./tween";
import type {TweenStartOptions} from "./tween";

const NO_START_OPTIONS: TweenStartOptions<ReadonlyVec3> = {};

export class TweenPosition extends Tween {
    public readonly from: Vec3 = Vec3.alloc();
    public readonly to: Vec3 = Vec3.alloc();

    public setup(entity: Entity, writer: EntityWriteOptions): void {
        addComponentUnlessPending(writer, entity, new LocalPosition());
    }

    public static start(writer: EntityWriteOptions, entity: Entity, to: ReadonlyVec3, durationMs: number, options: TweenStartOptions<ReadonlyVec3> = NO_START_OPTIONS): TweenPosition {
        return startVectorTween(writer, entity, new TweenPosition(), to, durationMs, options);
    }
}
