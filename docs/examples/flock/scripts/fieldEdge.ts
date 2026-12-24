import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {seededRandomOf} from "@jsengine/engine/math";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {Field} from "./field";
import {FreeGround, FreeGroundSystem} from "./freeGround";
import {Wandering} from "./sheep";
import {SHEEP_HALF_HEIGHT, SHEEP_HALF_WIDTH} from "./sheepBody";

const RANDOM_SEED = 13;
const LOST_UNITS = 20;

export class FieldEdgeSystem extends System {
    private readonly _fields = this.createEntityQuery([Field]);
    private readonly _sheep = this.createEntityQuery([Wandering, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [MotionSystem, FreeGroundSystem];
    }

    onUpdate(): void {
        if (this._fields.tryGetSingleton({field: Field})?.field.isOpen !== false) return;
        const ground = this.world.resources.get(FreeGround), random = seededRandomOf(this.world, RANDOM_SEED), {view} = ground;
        const left = view.left + SHEEP_HALF_WIDTH, top = view.top + SHEEP_HALF_HEIGHT, right = Math.max(left, view.right - SHEEP_HALF_WIDTH), bottom = Math.max(top, view.bottom - SHEEP_HALF_HEIGHT);
        this._sheep.stream({write: {position: LocalPosition, velocity: Velocity}}).forEach(({position, velocity}) => {
            if (ground.isElsewhere || ground.stepOut(position, velocity) === "trapped") Object.assign(position, ground.somewhere(random));
            const x = Math.max(left, Math.min(right, position.x)), y = Math.max(top, Math.min(bottom, position.y));
            if (x === position.x && y === position.y) return;
            const isLost = Math.abs(x - position.x) > LOST_UNITS || Math.abs(y - position.y) > LOST_UNITS;
            Object.assign(position, isLost ? ground.somewhere(random) ?? {x, y} : {x, y});
            if (x !== position.x || y !== position.y) return;
            if (x === left || x === right) velocity.xUnitsPerSecond = Math.abs(velocity.xUnitsPerSecond) * (x === left ? 1 : -1);
            if (y === top || y === bottom) velocity.yUnitsPerSecond = Math.abs(velocity.yUnitsPerSecond) * (y === top ? 1 : -1);
        });
    }
}
