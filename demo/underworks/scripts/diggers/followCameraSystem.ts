import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, PredictedSimulationGroup} from "@jsengine/engine/network";
import {Camera} from "@jsengine/engine/rendering";
import {InterpolatedTransform, LocalPosition} from "@jsengine/engine/translation";
import {UnderworksConfig} from "../../generated/resources";
import {Digger} from "./diggerComponents";

const DIGGER_ROWS = {read: {owner: GhostOwner, position: LocalPosition}};
const CAMERA_ROWS = {write: {position: LocalPosition, interpolation: InterpolatedTransform}};

export class FollowCameraSystem extends System {
    private readonly _diggers = this.createEntityQuery([Digger, GhostOwner, LocalPosition]);
    private readonly _cameras = this.createEntityQuery([Camera, LocalPosition, InterpolatedTransform]);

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
        const localOwner = localGhostOwnerOf(this.world), {followMs, jumpBeyondUnits} = this.world.resources.get(UnderworksConfig).camera;
        const share = 1 - Math.exp(-this.world.loopTiming.tickDeltaMs / followMs);
        this._diggers.stream(DIGGER_ROWS).consume(({owner, position: {x, y}}) => {
            if (owner.connectionId !== localOwner) return;
            this._cameras.stream(CAMERA_ROWS).consume(({position, interpolation}) => {
                const isFar = Math.hypot(x - position.x, y - position.y) > jumpBeyondUnits;
                position.x = isFar ? x : position.x + (x - position.x) * share;
                position.y = isFar ? y : position.y + (y - position.y) * share;
                if (isFar) interpolation.snap();
            });
        });
    }
}
