import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {FULL_TURN_RAD, MS_PER_SECOND, seededRandomOf} from "@jsengine/engine/math";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {Wandering} from "./sheep";

const LONGEST_WALK_SECONDS = 3;
const RANDOM_SEED = 7;

export class WanderingSystem extends System {
    private readonly _wanderers = this.createEntityQuery([Wandering, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore() {
        return [MotionSystem];
    }

    onUpdate(): void {
        const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        const random = seededRandomOf(this.world, RANDOM_SEED);
        this._wanderers.stream({write: {wandering: Wandering, velocity: Velocity}}).forEach(({wandering, velocity}) => {
            wandering.secondsToNextTurn -= seconds;
            if (wandering.secondsToNextTurn > 0) return;
            const direction = random.next() * FULL_TURN_RAD;
            velocity.xUnitsPerSecond = Math.cos(direction) * wandering.unitsPerSecond;
            velocity.yUnitsPerSecond = Math.sin(direction) * wandering.unitsPerSecond;
            wandering.secondsToNextTurn = random.next() * LONGEST_WALK_SECONDS;
        });
    }
}
