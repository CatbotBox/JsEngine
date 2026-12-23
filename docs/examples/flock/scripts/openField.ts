import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {seededRandomOf} from "@jsengine/engine/math";
import {MotionSystem, Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {Errand} from "./errand";
import {Field} from "./field";
import {FreeGround, FreeGroundSystem} from "./freeGround";
import {Wandering} from "./sheep";

const RANDOM_SEED = 11;
const MOST_SECONDS_ON_THE_WAY = 6;
const SLOWEST_UNITS_PER_SECOND = 14;
const SPREAD_UNITS_PER_SECOND = 24;
const NO_TIME_MS = 0;
const WALKING_TOLERANCE = 0.01;

export class OpenFieldSystem extends System {
    private readonly _fields = this.createEntityQuery([Field]);
    private readonly _sheep = this.createEntityQuery([Wandering, Errand, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [MotionSystem, FreeGroundSystem];
    }

    onUpdate(): void {
        if (this._fields.tryGetSingleton({field: Field})?.field.isOpen !== true) return;
        const ground = this.world.resources.get(FreeGround), random = seededRandomOf(this.world, RANDOM_SEED), standsStill = this.world.time.deltaTimeMs === NO_TIME_MS;
        this._sheep.stream({read: {wandering: Wandering}, write: {position: LocalPosition, errand: Errand, velocity: Velocity}}).forEach(({wandering, position, errand, velocity}) => {
            const isWalking = Math.hypot(velocity.xUnitsPerSecond, velocity.yUnitsPerSecond) <= Math.abs(wandering.unitsPerSecond) + WALKING_TOLERANCE;
            if (isWalking) ground.turnInwards(position, velocity);
            const meeting = !ground.isElsewhere && ground.isInSight(position) ? ground.stepOut(position, velocity) : "trapped";
            if (meeting === "nothing") return;
            errand.secondsLeft = 0;
            if (meeting === "edge") return;
            if (standsStill || ground.isFarAway(position)) {
                Object.assign(position, ground.somewhere(random));
                return;
            }
            const entrance = ground.entrance(random);
            if (entrance === undefined) return;
            position.x = entrance.from.x;
            position.y = entrance.from.y;
            errand.toX = entrance.to.x;
            errand.toY = entrance.to.y;
            errand.secondsLeft = MOST_SECONDS_ON_THE_WAY;
            errand.unitsPerSecond = SLOWEST_UNITS_PER_SECOND + random.next() * SPREAD_UNITS_PER_SECOND;
        });
    }
}
