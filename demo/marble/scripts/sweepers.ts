import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import {AudioOneShot} from "@jsengine/engine/audio";
import {AngularVelocity} from "@jsengine/engine/motion";
import {ContactEvents} from "@jsengine/engine/physics";
import {EFFECTS_BUS} from "./audioBuses";
import {Marble} from "./components";
import {SweeperArm, SweeperPace, TurnDirection} from "./pieceComponents";
import {MarbleConfig, MarbleState} from "../generated/config";
import type {Sweepers} from "../generated/config";

const NO_HITS = 0;
const CLOCKWISE_SIGN = 1;
const COUNTERCLOCKWISE_SIGN = -1;
const ARM_ROWS = {read: {arm: SweeperArm}, write: {spin: AngularVelocity}};

export function sweeperRadiansPerSecond(tuning: Sweepers, arm: Readonly<Pick<SweeperArm, "pace" | "direction">>): number {
    const speed = arm.pace === SweeperPace.Fast ? tuning.fastRadiansPerSecond : tuning.slowRadiansPerSecond;
    return speed * (arm.direction === TurnDirection.Clockwise ? CLOCKWISE_SIGN : COUNTERCLOCKWISE_SIGN);
}

export class SweeperArmSystem extends System {
    private readonly hits = new ContactEvents(this, [Marble], {others: [SweeperArm]});
    private readonly arms = this.createEntityQuery([SweeperArm, AngularVelocity]);
    private _tuning!: Sweepers;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this.arms);
    }

    onUpdate(): void {
        const config = this.world.resources.get(MarbleConfig), entered = this.hits.update().entered;
        this._tuning = config.sweepers;
        this.arms.stream(ARM_ROWS).consume(this.turn);
        const clip = config.sounds.sweeperHit;
        if (entered.count > NO_HITS && clip !== undefined && !this.world.resources.get(MarbleState).paused) AudioOneShot.play(this.world, clip, {volume: this._tuning.hitVolume, bus: EFFECTS_BUS});
    }

    private readonly turn = ({arm, spin}: {arm: Readonly<Pick<SweeperArm, "pace" | "direction">>; spin: AngularVelocity}): typeof Unchanged | undefined => {
        const radiansPerSecond = sweeperRadiansPerSecond(this._tuning, arm);
        if (spin.yRadiansPerSecond === radiansPerSecond) return Unchanged;
        spin.yRadiansPerSecond = radiansPerSecond;
        return undefined;
    };
}
