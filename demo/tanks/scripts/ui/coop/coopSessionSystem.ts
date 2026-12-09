import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import {LocalGameServer, LocalGameServerState, NetworkClient, NetworkClientState} from "@jsengine/engine/network";
import {TanksConfig} from "../../../generated/config";
import {adoptConnection, connectToOwnServer, coopSessionOf, finishCoop, TanksCoopRole, TanksCoopStage} from "./coopSession";
import type {TanksCoopSession} from "./coopSession";
import {hostFailureNotice, joinFailureNotice, lostConnectionNotice} from "./coopFailures";
import {rememberJoinedAddress} from "./recentAddresses";

const NO_ADDRESS = "";

export class TanksCoopSessionSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        const session = coopSessionOf(this.world), client = this.world.resources.get(NetworkClient);
        switch (session.stage) {
            case TanksCoopStage.Idle:
                if (client.state !== NetworkClientState.Disconnected) adoptConnection(session);
                return;
            case TanksCoopStage.StartingServer:
                this.followServerStart(session);
                return;
            case TanksCoopStage.Connecting:
                this.followConnect(session, client);
                return;
            case TanksCoopStage.Playing:
                this.followGame(session, client);
                return;
        }
    }

    private followServerStart(session: TanksCoopSession): void {
        const local = this.world.resources.tryGet(LocalGameServer);
        if (local === undefined || local.state === LocalGameServerState.Stopped) {
            finishCoop(session);
            return;
        }
        if (local.state === LocalGameServerState.Failed) {
            session.notice = hostFailureNotice(this.world.resources.get(TanksConfig).coop.menu, local.failure);
            local.stop();
            finishCoop(session);
            return;
        }
        if (local.state === LocalGameServerState.Running) connectToOwnServer(this.world, session, local.port);
    }

    private followConnect(session: TanksCoopSession, client: NetworkClient): void {
        const menu = this.world.resources.get(TanksConfig).coop.menu;
        if (client.state === NetworkClientState.Connected) {
            session.stage = TanksCoopStage.Playing;
            const remembers = session.role === TanksCoopRole.Joining && session.address !== NO_ADDRESS;
            if (remembers) rememberJoinedAddress(this.world, session.address, menu.recentAddresses);
            return;
        }
        if (client.state !== NetworkClientState.Disconnected) return;
        if (!session.leaving) session.notice = joinFailureNotice(menu, session, client);
        if (client.rejectReason !== undefined) console.warn(`Tanks: the server refused this game: ${client.closeDetail}`);
        this.end(session);
    }

    private followGame(session: TanksCoopSession, client: NetworkClient): void {
        if (client.state !== NetworkClientState.Disconnected) return;
        if (!session.leaving) session.notice = lostConnectionNotice(this.world.resources.get(TanksConfig).coop.menu, client);
        this.end(session);
    }

    private end(session: TanksCoopSession): void {
        if (session.role === TanksCoopRole.Hosting) this.world.resources.tryGet(LocalGameServer)?.stop();
        finishCoop(session);
    }
}
