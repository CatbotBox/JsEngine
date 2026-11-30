import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Vec4} from "../math/types/vec";
import type {ReadonlyVec4} from "../math/types/vec";
import {LocalRotation} from "../translation/localRotation";
import {addComponentUnlessPending, startVectorTween, Tween} from "./tween";
import type {TweenStartOptions} from "./tween";

const IDENTITY_W = 1;
const NO_START_OPTIONS: TweenStartOptions<ReadonlyVec4> = {};

export class TweenRotation extends Tween {
    public readonly from: Vec4 = Vec4.alloc(0, 0, 0, IDENTITY_W);
    public readonly to: Vec4 = Vec4.alloc(0, 0, 0, IDENTITY_W);

    public setup(entity: Entity, writer: EntityWriteOptions): void {
        addComponentUnlessPending(writer, entity, new LocalRotation());
    }

    public static start(writer: EntityWriteOptions, entity: Entity, to: ReadonlyVec4, durationMs: number, options: TweenStartOptions<ReadonlyVec4> = NO_START_OPTIONS): TweenRotation {
        return startVectorTween(writer, entity, new TweenRotation(), to, durationMs, options);
    }
}
