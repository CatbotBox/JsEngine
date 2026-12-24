import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {HALF} from "@jsengine/engine/math";
import {Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {Marble, MarbleLift} from "./marbleRun";
import {LIFT_WIDTH, MARBLE_RADIUS} from "./runPlan";

const UNITS_PER_SECOND = 1.6;
const REACH_ABOVE = 3 * MARBLE_RADIUS;
const ARRIVED_UNITS = 0.02;

export class MarbleLiftSystem extends System {
    private readonly _lifts = this.createEntityQuery([MarbleLift, LocalPosition, Velocity]);
    private readonly _marbles = this.createEntityQuery([Marble, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lifts);
    }

    onUpdate(): void {
        const marble = this._marbles.tryGetSingleton({position: LocalPosition})?.position;
        this._lifts.stream({read: {lift: MarbleLift, position: LocalPosition}, write: {velocity: Velocity}}).forEach(({lift, position, velocity}) => {
            const isLoaded = marble !== undefined && Math.abs(marble.x - position.x) < LIFT_WIDTH * HALF && marble.y > position.y && marble.y < position.y + REACH_ABOVE;
            const way = (isLoaded ? lift.highest : lift.lowest) - position.y;
            velocity.yUnitsPerSecond = Math.abs(way) < ARRIVED_UNITS ? 0 : Math.sign(way) * UNITS_PER_SECOND;
        });
    }
}
