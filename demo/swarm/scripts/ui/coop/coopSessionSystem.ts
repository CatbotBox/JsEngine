import {BeforeTranslationSystemGroup, NetworkRoles, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {LocalGameServer, LocalGameServerState, NetworkClient, NetworkClientState} from "@jsengine/engine/network";
import {SwarmConfig, SwarmState} from "../../../generated/config";
import {loadSceneLoggingFailures, reloadSwarmState, TITLE_SCENE_FILE} from "../../flow/runTransitions";
import {SwarmControlSystem} from "../../flow/controlSystem";
import {adoptConnection, connectToOwnServer, coopSessionOf, finishCoop, SwarmCoopRole, SwarmCoopStage} from "./coopSession";
import type {SwarmCoopSession} from "./coopSession";
import {hostFailureNotice, joinFailureNotice, lostConnectionNotice} from "./coopFailures";
import {rememberJoinedAddress} from "./recentAddresses";

const NO_ADDRESS = "";

export class SwarmCoopSessionSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [SwarmControlSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(SwarmConfig);
        this.requireResourceForUpdate(SwarmState);
    }

    onUpdate(): void {
        const session = coopSessionOf(this.world), client = this.world.resources.get(NetworkClient);
        switch (session.stage) {
            case SwarmCoopStage.Idle:
                if (client.state !== NetworkClientState.Disconnected) adoptConnection(session);
                return;
            case SwarmCoopStage.StartingServer:
                this.followServerStart(session);
                return;
            case SwarmCoopStage.Connecting:
                this.followConnect(session, client);
                return;
            case SwarmCoopStage.Playing:
                this.followGame(session, client);
                return;
        }
    }

    private followServerStart(session: SwarmCoopSession): void {
        const local = this.world.resources.tryGet(LocalGameServer);
        if (local === undefined || local.state === LocalGameServerState.Stopped) {
            finishCoop(session);
            return;
        }
        if (local.state === LocalGameServerState.Failed) {
            session.notice = hostFailureNotice(this.world.resources.get(SwarmConfig).coop.menu, local.failure);
            local.stop();
            finishCoop(session);
            return;
        }
        if (local.state === LocalGameServerState.Running) connectToOwnServer(this.world, session, local.port);
    }

    private followConnect(session: SwarmCoopSession, client: NetworkClient): void {
        if (client.state === NetworkClientState.Connected) {
            session.stage = SwarmCoopStage.Playing;
            const remembers = session.role === SwarmCoopRole.Joining && session.address !== NO_ADDRESS;
            if (remembers) rememberJoinedAddress(this.world, session.address, this.world.resources.get(SwarmConfig).coop.menu.recentAddresses);
            return;
        }
        if (client.state !== NetworkClientState.Disconnected) return;
        if (!session.leaving) session.notice = joinFailureNotice(this.world.resources.get(SwarmConfig).coop.menu, session, client);
        if (client.rejectReason !== undefined) console.warn(`Swarm: the server refused this game: ${client.closeDetail}`);
        this.end(session);
    }

    private followGame(session: SwarmCoopSession, client: NetworkClient): void {
        if (client.state !== NetworkClientState.Disconnected) return;
        if (!session.leaving) {
            session.notice = lostConnectionNotice(this.world.resources.get(SwarmConfig).coop.menu, client);
            reloadSwarmState(this.world, this.world.resources.get(SwarmState));
            void loadSceneLoggingFailures(this.world, TITLE_SCENE_FILE);
        }
        this.end(session);
    }

    private end(session: SwarmCoopSession): void {
        if (session.role === SwarmCoopRole.Hosting) this.world.resources.tryGet(LocalGameServer)?.stop();
        finishCoop(session);
    }
}
