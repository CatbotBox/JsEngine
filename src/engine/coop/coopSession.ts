import {Resource} from "../core/resource";
import type {World} from "../core/world";
import {LocalGameServer, LocalGameServerState} from "../network/localGameServer";
import {NetworkClient, NetworkClientState} from "../network/networkClient";
import type {JoinTarget} from "./joinAddress";
import type {FoundMatch, MatchAnswer} from "./quickPlay/matchRequests";
import {MatchSearch} from "./quickPlay/matchSearch";

export const CoopStage = {
    Idle: "idle",
    FindingMatch: "findingMatch",
    StartingServer: "startingServer",
    Connecting: "connecting",
    Connected: "connected",
} as const;

export type CoopStage = typeof CoopStage[keyof typeof CoopStage];

export const CoopRole = {
    Joining: "joining",
    Hosting: "hosting",
    Matched: "matched",
} as const;

export type CoopRole = typeof CoopRole[keyof typeof CoopRole];

export interface CoopNotice {
    readonly heading: string;
    readonly message: string;
    readonly offersQuickPlay?: boolean;
}

export const NO_JOIN_ADDRESS = "";
export const NO_JOIN_PORT = 0;
export const ANY_HOSTED_MODE = "";
export const NO_MATCH_CODE = "";

const LOOPBACK_HOST = "127.0.0.1";

export class CoopSession extends Resource {
    public stage: CoopStage = CoopStage.Idle;
    public role: CoopRole = CoopRole.Joining;
    public address = NO_JOIN_ADDRESS;
    public port = NO_JOIN_PORT;
    public hostedMode = ANY_HOSTED_MODE;
    public matchCode = NO_MATCH_CODE;
    public matchSearch: MatchSearch | undefined = undefined;
    public leaving = false;
    public ended = false;
    public notice: CoopNotice | undefined = undefined;

    public get noticeOffersQuickPlay(): boolean {
        return this.notice?.offersQuickPlay === true;
    }
}

export function coopSessionOf(world: World): CoopSession {
    return world.resources.getOrCreate(CoopSession);
}

export function canJoinCoop(world: World): boolean {
    return world.resources.tryGet(NetworkClient) !== undefined;
}

export function canHostCoop(world: World): boolean {
    const local = world.resources.tryGet(LocalGameServer);
    return local !== undefined && local.unavailableReason === undefined;
}

export function isHostingCoop(world: World): boolean {
    const session = world.resources.tryGet(CoopSession);
    return session !== undefined && session.role === CoopRole.Hosting && session.stage !== CoopStage.Idle;
}

export function choosesCoopMode(world: World): boolean {
    const session = world.resources.tryGet(CoopSession);
    return session !== undefined && session.role !== CoopRole.Joining && session.stage !== CoopStage.Idle;
}

function follow(session: CoopSession, stage: CoopStage, role: CoopRole, address: string, port: number): void {
    session.stage = stage;
    session.role = role;
    session.address = address;
    session.port = port;
    session.matchCode = NO_MATCH_CODE;
    session.matchSearch = undefined;
    session.leaving = false;
}

function begin(session: CoopSession, stage: CoopStage, role: CoopRole, address: string, port: number): void {
    session.ended = false;
    follow(session, stage, role, address, port);
}

export function joinCoop(world: World, target: JoinTarget): void {
    const client = world.resources.get(NetworkClient), session = coopSessionOf(world);
    if (client.state !== NetworkClientState.Disconnected || session.stage !== CoopStage.Idle) return;
    begin(session, CoopStage.Connecting, CoopRole.Joining, target.address, target.port);
    client.connect(target.url);
}

export function hostCoop(world: World, hostedMode: string = ANY_HOSTED_MODE): void {
    const local = world.resources.tryGet(LocalGameServer), session = coopSessionOf(world);
    if (local === undefined || !canHostCoop(world) || session.stage !== CoopStage.Idle) return;
    if (local.state !== LocalGameServerState.Stopped) local.stop();
    begin(session, CoopStage.StartingServer, CoopRole.Hosting, NO_JOIN_ADDRESS, local.defaultPort);
    session.hostedMode = hostedMode;
    local.start();
}

export function findCoopMatch(world: World, ask: () => Promise<MatchAnswer>): void {
    const client = world.resources.tryGet(NetworkClient), session = coopSessionOf(world);
    if (client?.state !== NetworkClientState.Disconnected || session.stage !== CoopStage.Idle) return;
    begin(session, CoopStage.FindingMatch, CoopRole.Matched, NO_JOIN_ADDRESS, NO_JOIN_PORT);
    session.hostedMode = ANY_HOSTED_MODE;
    session.notice = undefined;
    session.matchSearch = new MatchSearch(ask());
}

export function connectToMatch(world: World, session: CoopSession, {code, mode, playUrl}: FoundMatch): void {
    session.matchSearch = undefined;
    session.matchCode = code;
    session.hostedMode = mode;
    session.stage = CoopStage.Connecting;
    world.resources.get(NetworkClient).connect(playUrl);
}

export function adoptConnection(session: CoopSession): void {
    begin(session, CoopStage.Connecting, CoopRole.Joining, NO_JOIN_ADDRESS, NO_JOIN_PORT);
}

export function connectToOwnServer(world: World, session: CoopSession, port: number): void {
    session.port = port;
    session.stage = CoopStage.Connecting;
    world.resources.get(NetworkClient).connect(`ws://${LOOPBACK_HOST}:${port}`);
}

export function finishCoop(session: CoopSession): void {
    follow(session, CoopStage.Idle, CoopRole.Joining, NO_JOIN_ADDRESS, NO_JOIN_PORT);
}

export function leaveCoop(world: World): void {
    const session = coopSessionOf(world), local = world.resources.tryGet(LocalGameServer), client = world.resources.tryGet(NetworkClient);
    if (session.stage === CoopStage.StartingServer || session.stage === CoopStage.FindingMatch) {
        if (session.role === CoopRole.Hosting) local?.stop();
        finishCoop(session);
        return;
    }
    if (session.stage === CoopStage.Idle) {
        if (client === undefined || client.state === NetworkClientState.Disconnected) return;
        adoptConnection(session);
    }
    session.leaving = true;
    client?.disconnect();
    if (session.role === CoopRole.Hosting) local?.stop();
}

export function endCoop(world: World, notice: CoopNotice): void {
    leaveCoop(world);
    coopSessionOf(world).notice = notice;
}

export function takeCoopEnded(world: World): boolean {
    const session = world.resources.tryGet(CoopSession);
    if (session === undefined || !session.ended) return false;
    session.ended = false;
    return true;
}
