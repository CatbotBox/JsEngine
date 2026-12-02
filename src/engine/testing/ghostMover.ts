import {createSystems, NetworkRoles, System} from "../core";
import {NetworkId} from "../network/networkId";
import {LocalPosition} from "../translation/localPosition";
import type {ReplicationRig} from "./replicationRig";

export const NO_STEP = 0;

export class GhostMover extends System {
    public stepXUnits = NO_STEP;
    public writesLeft = 0;
    private readonly drones = this.createEntityQuery([NetworkId, LocalPosition]);

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public onUpdate(): void {
        if (this.writesLeft === 0) return;
        this.writesLeft--;
        const step = this.stepXUnits;
        this.drones.stream({write: {position: LocalPosition}}).consume(({position}) => {
            position.x += step;
        });
    }
}

export function ghostMoverOf(rig: ReplicationRig): GhostMover {
    createSystems(rig.server.world, [GhostMover], NetworkRoles.Server);
    return rig.server.world.getOrCreateSystem(GhostMover);
}
