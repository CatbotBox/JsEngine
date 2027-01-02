import {SpriteAnimator} from "@jsengine/engine/animation";
import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PredictedSimulationGroup} from "@jsengine/engine/network";
import {LocalPosition} from "@jsengine/engine/translation";
import {UnderworksConfig} from "../../generated/resources";
import {Digger, DiggerFacing, DiggerPose} from "./diggerComponents";

const WALK_ENDS_AFTER_MS = 90;
const TURNS_FROM_UNITS = 0.02;
const NOT_STILL_MS = 0;
const POSE_ROWS = {read: {digger: Digger, position: LocalPosition}, write: {pose: DiggerPose, animator: SpriteAnimator}};

export function facingAlong(x: number, y: number): DiggerFacing {
    if (Math.abs(x) >= Math.abs(y)) return x < 0 ? DiggerFacing.Left : DiggerFacing.Right;
    return y < 0 ? DiggerFacing.Up : DiggerFacing.Down;
}

export class DiggerPoseSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, DiggerPose, SpriteAnimator, LocalPosition]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public override updateAfter(): readonly SystemCtor<System>[] {
        return [PredictedSimulationGroup];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(UnderworksConfig);
        this.requireAnyForUpdate(this._diggers);
    }

    public onUpdate(): void {
        const {suits} = this.world.resources.get(UnderworksConfig), tickMs = this.world.loopTiming.tickDeltaMs;
        this._diggers.stream(POSE_ROWS).consume(({digger, position, pose, animator}) => {
            const movedX = position.x - pose.lastX, movedY = position.y - pose.lastY, hasMoved = Math.hypot(movedX, movedY) > TURNS_FROM_UNITS;
            pose.lastX = position.x;
            pose.lastY = position.y;
            pose.stillMs = hasMoved ? NOT_STILL_MS : pose.stillMs + tickMs;
            if (hasMoved) pose.facing = facingAlong(movedX, movedY);
            const clip = `${pose.stillMs < WALK_ENDS_AFTER_MS ? "walk" : "idle"}${pose.facing}`;
            if (pose.shownSuit === digger.suit && animator.clip === clip) return Unchanged;
            if (pose.shownSuit !== digger.suit) animator.animation = suits[digger.suit % suits.length];
            pose.shownSuit = digger.suit;
            animator.play(clip);
            return undefined;
        });
    }
}
