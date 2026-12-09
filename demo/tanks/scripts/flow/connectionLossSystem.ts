import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {NetworkClient} from "@jsengine/engine/network";
import {isConnectedClient} from "../session";
import {runRequestsOf} from "./runTransitions";

export class ConnectionLossSystem extends System {
    private _wasConnected = false;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    onUpdate(): void {
        const connected = isConnectedClient(this.world);
        if (this._wasConnected && !connected) runRequestsOf(this.world).returnToTitle = true;
        this._wasConnected = connected;
    }
}
