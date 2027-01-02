import {NetworkRoles, System} from "@jsengine/engine/core";
import {gameMessage, NetworkServer} from "@jsengine/engine/network";
import {SAVED_COUNT, savedRecord} from "@jsengine/engine/saveData";

export const WAVE = gameMessage({number: 1, name: "wave", shape: savedRecord({times: SAVED_COUNT}), perSecond: 1});

export class VisitorSystem extends System {
    private lastText = "";

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        const server = this.world.resources.getOrCreate(NetworkServer);
        server.receive(WAVE, value => server.sendToAll(WAVE, value));
    }

    public onUpdate(): void {
        const text = JSON.stringify(this.world.resources.get(NetworkServer).connections.map(({id, playerId, isAway, rejoins}) => ({id, playerId, isAway, rejoins})));
        if (text === this.lastText) return;
        this.lastText = text;
        console.log(`visitors ${text}`);
    }
}
