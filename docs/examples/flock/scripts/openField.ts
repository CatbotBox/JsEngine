import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {seededRandomOf} from "@jsengine/engine/math";
import {MotionSystem} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {Errand} from "./errand";
import {Field} from "./field";
import {FreeGround, FreeGroundSystem} from "./freeGround";
import {Wandering} from "./sheep";

const RANDOM_SEED = 11;
const MOST_SECONDS_ON_THE_WAY = 4;

export class OpenFieldSystem extends System {
    private readonly _fields = this.createEntityQuery([Field]);
    private readonly _sheep = this.createEntityQuery([Wandering, Errand, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [MotionSystem, FreeGroundSystem];
    }

    onUpdate(): void {
        if (this._fields.tryGetSingleton({field: Field})?.field.isOpen !== true) return;
        const ground = this.world.resources.get(FreeGround), random = seededRandomOf(this.world, RANDOM_SEED);
        this._sheep.stream({write: {position: LocalPosition, wandering: Wandering, errand: Errand}}).forEach(({position, wandering, errand}) => {
            const meeting = ground.isInSight(position) ? ground.stepOut(position) : "trapped";
            if (meeting === "nothing") return;
            errand.secondsLeft = 0;
            wandering.secondsToNextTurn = 0;
            if (meeting === "edge") return;
            const entrance = ground.entrance(random);
            if (entrance === undefined) return;
            position.x = entrance.from.x;
            position.y = entrance.from.y;
            errand.toX = entrance.to.x;
            errand.toY = entrance.to.y;
            errand.secondsLeft = MOST_SECONDS_ON_THE_WAY;
        });
    }
}
