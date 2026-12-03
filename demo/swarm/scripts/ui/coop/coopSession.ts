import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {LocalGameServer, LocalGameServerState, NetworkClient, NetworkClientState} from "@jsengine/engine/network";
import type {JoinTarget} from "./joinAddress";

export const SwarmCoopStage = {
    Idle: "idle",
    StartingServer: "startingServer",
    Connecting: "connecting",
    Playing: "playing",
} as const;

export type SwarmCoopStage = typeof SwarmCoopStage[keyof typeof SwarmCoopStage];

export const SwarmCoopRole = {
    Joining: "joining",
    Hosting: "hosting",
} as const;

export type SwarmCoopRole = typeof SwarmCoopRole[keyof typeof SwarmCoopRole];

export interface SwarmCoopNotice {
    readonly heading: string;
    readonly message: string;
}

const NO_ADDRESS = "";
const NO_PORT = 0;
const LOOPBACK_HOST = "127.0.0.1";

export class SwarmCoopSession extends Resource {
    public stage: SwarmCoopStage = SwarmCoopStage.Idle;
    public role: SwarmCoopRole = SwarmCoopRole.Joining;
    public address = NO_ADDRESS;
    public port = NO_PORT;
    public leaving = false;
    public notice: SwarmCoopNotice | undefined = undefined;
}

export function coopSessionOf(world: World): SwarmCoopSession {
    return world.resources.getOrCreate(SwarmCoopSession);
}

export function canHost(world: World): boolean {
    const local = world.resources.tryGet(LocalGameServer);
    return local !== undefined && local.unavailableReason === undefined;
}

function begin(session: SwarmCoopSession, stage: SwarmCoopStage, role: SwarmCoopRole, address: string, port: number): void {
    session.stage = stage;
    session.role = role;
    session.address = address;
    session.port = port;
    session.leaving = false;
}

export function joinCoop(world: World, target: JoinTarget): void {
    const client = world.resources.get(NetworkClient), session = coopSessionOf(world);
    if (client.state !== NetworkClientState.Disconnected || session.stage !== SwarmCoopStage.Idle) return;
    begin(session, SwarmCoopStage.Connecting, SwarmCoopRole.Joining, target.address, target.port);
    client.connect(target.url);
}

export function hostCoop(world: World): void {
    const local = world.resources.tryGet(LocalGameServer), session = coopSessionOf(world);
    if (local === undefined || !canHost(world) || session.stage !== SwarmCoopStage.Idle) return;
    if (local.state !== LocalGameServerState.Stopped) local.stop();
    begin(session, SwarmCoopStage.StartingServer, SwarmCoopRole.Hosting, NO_ADDRESS, local.defaultPort);
    local.start();
}

export function adoptConnection(session: SwarmCoopSession): void {
    begin(session, SwarmCoopStage.Connecting, SwarmCoopRole.Joining, NO_ADDRESS, NO_PORT);
}

export function connectToOwnServer(world: World, session: SwarmCoopSession, port: number): void {
    session.port = port;
    session.stage = SwarmCoopStage.Connecting;
    world.resources.get(NetworkClient).connect(`ws://${LOOPBACK_HOST}:${port}`);
}

export function finishCoop(session: SwarmCoopSession): void {
    begin(session, SwarmCoopStage.Idle, SwarmCoopRole.Joining, NO_ADDRESS, NO_PORT);
}

export function leaveCoop(world: World): void {
    const session = coopSessionOf(world), local = world.resources.tryGet(LocalGameServer);
    if (session.stage === SwarmCoopStage.StartingServer) {
        local?.stop();
        finishCoop(session);
        return;
    }
    if (session.stage === SwarmCoopStage.Idle) adoptConnection(session);
    session.leaving = true;
    world.resources.tryGet(NetworkClient)?.disconnect();
    if (session.role === SwarmCoopRole.Hosting) local?.stop();
}
