import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {NetworkClient, NetworkClientState} from "../network/networkClient";
import {NetworkServer} from "../network/networkServer";
import {NetworkClientSystem, NetworkServerSystem} from "../network/networkSystems";
import {playerKeyringOf} from "./playerKeyring";
import {PlayerSettings} from "./playerSettings";
import {serverPlayersOf} from "./serverPlayers";

export class PlayerKeySystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [NetworkClientSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(PlayerSettings);
    }

    public onUpdate(): void {
        const client = this.world.resources.get(NetworkClient), keyring = playerKeyringOf(this.world);
        client.identity = keyring;
        if (!keyring.mustReturn || client.state !== NetworkClientState.Disconnected) return;
        keyring.mustReturn = false;
        client.reconnect();
    }
}

export class PlayerDoorSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Server;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [NetworkServerSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkServer);
        this.requireResourceForUpdate(PlayerSettings);
    }

    public onUpdate(): void {
        this.world.resources.get(NetworkServer).identity = serverPlayersOf(this.world);
    }
}

export const PLAYER_SYSTEMS: readonly SystemCtor<System>[] = [PlayerKeySystem, PlayerDoorSystem];
