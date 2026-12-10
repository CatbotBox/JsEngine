import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {LocalGameServer, LocalGameServerState, NetworkClient, NetworkClientState} from "@jsengine/engine/network";
import {TanksRun, TanksRunOptions} from "../../../generated/config";
import {ModeChoice} from "../../online/onlineComponents";
import type {JoinTarget} from "./joinAddress";

export const TanksCoopStage = {
    Idle: "idle",
    StartingServer: "startingServer",
    Connecting: "connecting",
    Playing: "playing",
} as const;

export type TanksCoopStage = typeof TanksCoopStage[keyof typeof TanksCoopStage];

export const TanksCoopRole = {
    Joining: "joining",
    Hosting: "hosting",
} as const;

export type TanksCoopRole = typeof TanksCoopRole[keyof typeof TanksCoopRole];

export type HostedMode = typeof ModeChoice.Coop | typeof ModeChoice.Versus | typeof ModeChoice.Survival;

export interface TanksCoopNotice {
    readonly heading: string;
    readonly message: string;
}

const NO_ADDRESS = "";
const NO_PORT = 0;
const NO_PRESSES = 0;
const NEXT_PRESS = 1;
const LOOPBACK_HOST = "127.0.0.1";

export class TanksCoopSession extends Resource {
    public stage: TanksCoopStage = TanksCoopStage.Idle;
    public role: TanksCoopRole = TanksCoopRole.Joining;
    public hostMode: HostedMode = ModeChoice.Coop;
    public address = NO_ADDRESS;
    public port = NO_PORT;
    public leaving = false;
    public retryPresses = NO_PRESSES;
    public menuOpen = false;
    public notice: TanksCoopNotice | undefined = undefined;
}

export function coopSessionOf(world: World): TanksCoopSession {
    return world.resources.getOrCreate(TanksCoopSession);
}

export function canHost(world: World): boolean {
    const local = world.resources.tryGet(LocalGameServer);
    return local !== undefined && local.unavailableReason === undefined;
}

export function hostsSurvival(world: World): boolean {
    return world.resources.tryGet(TanksRunOptions)?.run === TanksRun.Survival;
}

export function isHosting(world: World): boolean {
    const session = world.resources.tryGet(TanksCoopSession);
    return session !== undefined && session.role === TanksCoopRole.Hosting && session.stage !== TanksCoopStage.Idle;
}

function begin(session: TanksCoopSession, stage: TanksCoopStage, role: TanksCoopRole, address: string, port: number): void {
    session.stage = stage;
    session.role = role;
    session.address = address;
    session.port = port;
    session.leaving = false;
    session.retryPresses = NO_PRESSES;
}

export function joinCoop(world: World, target: JoinTarget): void {
    const client = world.resources.get(NetworkClient), session = coopSessionOf(world);
    if (client.state !== NetworkClientState.Disconnected || session.stage !== TanksCoopStage.Idle) return;
    begin(session, TanksCoopStage.Connecting, TanksCoopRole.Joining, target.address, target.port);
    client.connect(target.url);
}

export function hostCoop(world: World, mode: HostedMode): void {
    const local = world.resources.tryGet(LocalGameServer), session = coopSessionOf(world);
    if (local === undefined || !canHost(world) || session.stage !== TanksCoopStage.Idle) return;
    if (local.state !== LocalGameServerState.Stopped) local.stop();
    begin(session, TanksCoopStage.StartingServer, TanksCoopRole.Hosting, NO_ADDRESS, local.defaultPort);
    session.hostMode = mode;
    local.start();
}

export function adoptConnection(session: TanksCoopSession): void {
    begin(session, TanksCoopStage.Connecting, TanksCoopRole.Joining, NO_ADDRESS, NO_PORT);
}

export function connectToOwnServer(world: World, session: TanksCoopSession, port: number): void {
    session.port = port;
    session.stage = TanksCoopStage.Connecting;
    world.resources.get(NetworkClient).connect(`ws://${LOOPBACK_HOST}:${port}`);
}

export function finishCoop(session: TanksCoopSession): void {
    begin(session, TanksCoopStage.Idle, TanksCoopRole.Joining, NO_ADDRESS, NO_PORT);
}

export function requestTeamRetry(world: World): void {
    coopSessionOf(world).retryPresses += NEXT_PRESS;
}

export function leaveCoop(world: World): void {
    const session = coopSessionOf(world), local = world.resources.tryGet(LocalGameServer);
    if (session.stage === TanksCoopStage.StartingServer) {
        local?.stop();
        finishCoop(session);
        return;
    }
    if (session.stage === TanksCoopStage.Idle) adoptConnection(session);
    session.leaving = true;
    world.resources.tryGet(NetworkClient)?.disconnect();
    if (session.role === TanksCoopRole.Hosting) local?.stop();
}
