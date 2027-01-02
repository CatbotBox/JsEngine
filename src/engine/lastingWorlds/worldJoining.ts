import {NetworkRoles} from "../core/networkRoles";
import {Resource} from "../core/resource";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import type {World} from "../core/world";
import {NetworkClient, NetworkClientState} from "../network/networkClient";
import {NetworkCloseReason} from "../network/networkCloseReason";
import {NetworkRejectReason} from "../network/networkMessages";
import {NetworkClientSystem} from "../network/networkSystems";
import {fixedRoute, RouteAnswerKind, siteRoute} from "./worldRoute";
import type {RouteAnswer, WorldRoute} from "./worldRoute";

export const WorldJoinState = {
    PlayingAlone: "playingAlone",
    Joining: "joining",
    Joined: "joined",
    Lost: "lost",
    Full: "full",
    Outdated: "outdated",
    Refused: "refused",
} as const;

export type WorldJoinState = typeof WorldJoinState[keyof typeof WorldJoinState];

export const JOIN_WAITS_MS: readonly number[] = [500, 1000, 2000, 4000, 8000];

const SHORTEST_WAIT_SHARE = 0.5;
const AT_ONCE_MS = 0;
const NO_TRIES = 0;
const OUTDATED_REASONS: readonly unknown[] = [NetworkRejectReason.ProtocolMismatch, NetworkRejectReason.ReplicationMismatch, NetworkRejectReason.InputCommandMismatch];
const CROWDED_REASONS: readonly unknown[] = [NetworkRejectReason.ServerFull, NetworkRejectReason.TooManyFromHere, NetworkRejectReason.TooManyNewPlayers];

export class WorldJoining extends Resource {
    public state: WorldJoinState = WorldJoinState.Joining;
}

export function isPlayingAlone(world: World): boolean {
    const joining = world.resources.tryGet(WorldJoining);
    return joining === undefined ? world.resources.tryGet(NetworkClient)?.latestUrlOrNone === undefined : joining.state === WorldJoinState.PlayingAlone;
}

export class WorldJoiningSystem extends System {
    private _routeOrNone: WorldRoute | undefined;
    private _hasRoute = false;
    private _isAsking = false;
    private _isTrying = false;
    private _wasJoined = false;
    private _hasEverJoined = false;
    private _openedVersion: string | undefined;
    private _latestVersion: string | undefined;
    private _tries = NO_TRIES;
    private _nextTryInMs = AT_ONCE_MS;

    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    public override updateBefore(): readonly SystemCtor<System>[] {
        return [NetworkClientSystem];
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(NetworkClient);
        this.requireResourceForUpdate(WorldJoining);
    }

    public onUpdate(): void {
        const client = this.world.resources.get(NetworkClient), joining = this.world.resources.get(WorldJoining);
        if (!this._hasRoute) this.findRoute(client, joining);
        if (this._routeOrNone === undefined) return;
        if (client.state === NetworkClientState.Connected) this.noteJoined(joining, this._routeOrNone);
        else if (client.state !== NetworkClientState.Disconnected && this._wasJoined) this.noteComingBack(joining);
        if (client.state !== NetworkClientState.Disconnected) return;
        if (this._wasJoined || this._isTrying) this.noteEnded(client, joining);
        this._nextTryInMs -= this.world.time.tickDeltaTimeMs;
        if (this._routeOrNone !== undefined && !this._isAsking && this._nextTryInMs <= AT_ONCE_MS) this.tryRoute(client, joining, this._routeOrNone);
    }

    private findRoute(client: NetworkClient, joining: WorldJoining): void {
        const url = client.latestUrlOrNone;
        this._hasRoute = true;
        this._routeOrNone = url === undefined ? siteRoute(this.world.platform.site) : fixedRoute(url);
        this._isTrying = url !== undefined;
        if (this._routeOrNone === undefined) joining.state = WorldJoinState.PlayingAlone;
    }

    private noteJoined(joining: WorldJoining, route: WorldRoute): void {
        if (this._wasJoined) return;
        if (this._hasEverJoined) void route.ask().then(answer => this.noteVersion(joining, answer));
        this._wasJoined = this._hasEverJoined = true;
        this._isTrying = false;
        this._tries = NO_TRIES;
        joining.state = WorldJoinState.Joined;
    }

    private noteComingBack(joining: WorldJoining): void {
        this._wasJoined = false;
        this._isTrying = true;
        joining.state = WorldJoinState.Lost;
    }

    private noteEnded(client: NetworkClient, joining: WorldJoining): void {
        this._wasJoined = this._isTrying = false;
        if (OUTDATED_REASONS.includes(client.rejectReason)) {
            this.askForNewPage(joining);
        } else if (CROWDED_REASONS.includes(client.rejectReason)) {
            joining.state = WorldJoinState.Full;
        } else if (client.rejectReason !== undefined || client.closeReason === NetworkCloseReason.ClosedLocally) {
            joining.state = WorldJoinState.Refused;
            this._routeOrNone = undefined;
            return;
        } else {
            joining.state = WorldJoinState.Lost;
        }
        this.waitForNextTry();
    }

    private tryRoute(client: NetworkClient, joining: WorldJoining, route: WorldRoute): void {
        this._isAsking = true;
        void route.ask().then(answer => {
            this._isAsking = false;
            if (client.state !== NetworkClientState.Disconnected) return;
            if (answer.kind === RouteAnswerKind.NoWorld && !this._hasEverJoined) {
                this._routeOrNone = undefined;
                joining.state = WorldJoinState.PlayingAlone;
                return;
            }
            if (this.noteVersion(joining, answer) && answer.kind === RouteAnswerKind.Open) {
                this._isTrying = true;
                client.connect(route.url);
                return;
            }
            if (answer.kind === RouteAnswerKind.Full) joining.state = WorldJoinState.Full;
            else if (joining.state === WorldJoinState.Full) joining.state = WorldJoinState.Lost;
            this.waitForNextTry();
        });
    }

    private noteVersion(joining: WorldJoining, {versionOrNone: version}: RouteAnswer): boolean {
        if (version === undefined) return true;
        this._latestVersion = version;
        this._openedVersion ??= version;
        if (this._openedVersion === version) return true;
        this.askForNewPage(joining);
        return false;
    }

    private askForNewPage(joining: WorldJoining): void {
        joining.state = WorldJoinState.Outdated;
        if (this._latestVersion !== undefined) this.world.platform.reloadForUpdate?.(this._latestVersion);
    }

    private waitForNextTry(): void {
        const longestMs = JOIN_WAITS_MS[Math.min(this._tries, JOIN_WAITS_MS.length - 1)];
        this._tries++;
        this._nextTryInMs = longestMs * (SHORTEST_WAIT_SHARE + Math.random() * (1 - SHORTEST_WAIT_SHARE));
    }
}

export function installWorldJoining(world: World): WorldJoining {
    const joining = world.resources.insert(new WorldJoining());
    world.ensureSystemExists(WorldJoiningSystem);
    return joining;
}
