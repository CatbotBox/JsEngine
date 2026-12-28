import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {NetworkRoles} from "../core/networkRoles";
import {System} from "../core/system";
import {LocalGameServer, LocalGameServerState} from "../network/localGameServer";
import {NetworkClient, NetworkClientState} from "../network/networkClient";
import {hostFailureNotice, joinFailureNotice, lostConnectionNotice, matchRefusalNotice} from "./coopNotices";
import {adoptConnection, connectToMatch, connectToOwnServer, CoopRole, coopSessionOf, CoopStage, finishCoop, NO_JOIN_ADDRESS} from "./coopSession";
import type {CoopSession} from "./coopSession";
import {coopSettingsOf} from "./coopSettings";
import {rememberJoinedAddress} from "./recentJoinAddresses";

export class CoopSessionSystem extends System {
    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
    }

    onUpdate(): void {
        const session = coopSessionOf(this.world), client = this.world.resources.get(NetworkClient);
        switch (session.stage) {
            case CoopStage.Idle:
                if (client.state !== NetworkClientState.Disconnected) adoptConnection(session);
                return;
            case CoopStage.FindingMatch:
                this.followMatchSearch(session, client);
                return;
            case CoopStage.StartingServer:
                this.followServerStart(session);
                return;
            case CoopStage.Connecting:
                this.followConnect(session, client);
                return;
            case CoopStage.Connected:
                this.followConnection(session, client);
                return;
        }
    }

    private followMatchSearch(session: CoopSession, client: NetworkClient): void {
        if (client.state !== NetworkClientState.Disconnected) {
            adoptConnection(session);
            return;
        }
        const answer = session.matchSearch?.answer;
        if (answer === undefined) return;
        if (typeof answer !== "string") {
            connectToMatch(this.world, session, answer);
            return;
        }
        session.notice = matchRefusalNotice(coopSettingsOf(this.world), answer);
        finishCoop(session);
    }

    private followServerStart(session: CoopSession): void {
        const local = this.world.resources.tryGet(LocalGameServer);
        if (local === undefined || local.state === LocalGameServerState.Stopped) {
            finishCoop(session);
            return;
        }
        if (local.state === LocalGameServerState.Failed) {
            session.notice = hostFailureNotice(coopSettingsOf(this.world), local.failure);
            local.stop();
            finishCoop(session);
            return;
        }
        if (local.state === LocalGameServerState.Running) connectToOwnServer(this.world, session, local.port);
    }

    private followConnect(session: CoopSession, client: NetworkClient): void {
        const settings = coopSettingsOf(this.world);
        if (client.state === NetworkClientState.Connected) {
            session.stage = CoopStage.Connected;
            const typed = session.role === CoopRole.Joining && session.address !== NO_JOIN_ADDRESS;
            if (typed) rememberJoinedAddress(this.world, session.address, settings.keptRecentAddresses);
            return;
        }
        if (client.state !== NetworkClientState.Disconnected) return;
        if (!session.leaving) session.notice = joinFailureNotice(settings, session, client);
        if (client.rejectReason !== undefined) console.warn(`The server refused this client: ${client.closeDetail}`);
        this.end(session);
    }

    private followConnection(session: CoopSession, client: NetworkClient): void {
        if (client.state !== NetworkClientState.Disconnected) return;
        if (!session.leaving) session.notice = lostConnectionNotice(coopSettingsOf(this.world), session, client);
        session.ended = true;
        this.end(session);
    }

    private end(session: CoopSession): void {
        if (session.role === CoopRole.Hosting) this.world.resources.tryGet(LocalGameServer)?.stop();
        finishCoop(session);
    }
}
