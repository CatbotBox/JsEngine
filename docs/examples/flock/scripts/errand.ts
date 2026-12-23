import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {FleeingSystem} from "./fleeing";
import {Wandering} from "./sheep";
import {WanderingSystem} from "./wandering";

const RUNNING_UNITS_PER_SECOND = 26;
const NEAR_UNITS = 1;

export class Errand extends Component {
    public toX = 0;
    public toY = 0;
    public secondsLeft = 0;
}

export class ErrandSystem extends System {
    private readonly _runners = this.createEntityQuery([Errand, Wandering, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [WanderingSystem];
    }

    override updateBefore() {
        return [FleeingSystem, MotionSystem];
    }

    onUpdate(): void {
        const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._runners.stream({read: {position: LocalPosition}, write: {errand: Errand, wandering: Wandering, velocity: Velocity}}).forEach(({position, errand, wandering, velocity}) => {
            if (errand.secondsLeft <= 0) return;
            const x = errand.toX - position.x, y = errand.toY - position.y, distance = Math.hypot(x, y);
            errand.secondsLeft = distance < NEAR_UNITS ? 0 : errand.secondsLeft - seconds;
            wandering.secondsToNextTurn = 0;
            velocity.xUnitsPerSecond = distance < NEAR_UNITS ? 0 : x / distance * RUNNING_UNITS_PER_SECOND;
            velocity.yUnitsPerSecond = distance < NEAR_UNITS ? 0 : y / distance * RUNNING_UNITS_PER_SECOND;
        });
    }
}
