import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {PointerInWorld, PointerInWorldSystem} from "./pointerInWorld";
import {Afraid} from "./sheep";
import {WanderingSystem} from "./wandering";

export class FleeingSystem extends System {
    private readonly _afraid = this.createEntityQuery([Afraid, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [WanderingSystem, PointerInWorldSystem];
    }

    override updateBefore() {
        return [MotionSystem];
    }

    onUpdate(): void {
        const pointer = this.world.resources.get(PointerInWorld);
        this._afraid.stream({read: {afraid: Afraid, position: LocalPosition}, write: {velocity: Velocity}}).forEach(({afraid, position, velocity}) => {
            const x = position.x - pointer.x, y = position.y - pointer.y;
            const distance = Math.hypot(x, y);
            if (distance === 0 || distance > afraid.distanceUnits) return;
            velocity.xUnitsPerSecond = x / distance * afraid.unitsPerSecond;
            velocity.yUnitsPerSecond = y / distance * afraid.unitsPerSecond;
        });
    }
}
