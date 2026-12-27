import {errorText} from "../../engine/debugging/errorText";
import type {GameServerAddress} from "../../engine/network/gameServerRoutes";
import type {EditorRequest} from "../editorProtocol";
import {isEditorEventMessage} from "../editorProtocolGuards";
import type {HostedGameRequest} from "../project/hostedGameApi";
import type {HostedGameLinkListener} from "../project/hostedGameLink";
import type {EditorEventSource} from "./editorSession";
import {hostedGameMessage, hostingRequestOf} from "./hostedGameMessages";
import type {HostingAnswer} from "./hostedGameMessages";
import {isPlayStopped} from "./networkPlayWorlds";
import type {NetworkPlayNotice} from "./networkPlayWorlds";
import type {ProjectWorker} from "./projectWorker";
import type {ServedPlayers} from "./servedPlayers";

export interface OpenedPort {
    readonly address: GameServerAddress;
    follow(listener: HostedGameLinkListener): void;
    send(frames: readonly Uint8Array[]): void;
    close(): void;
}

export interface ServerWorld {
    readonly events: EditorEventSource;
    passFromPlayers(frames: Uint8Array[]): void;
    dispose(): void;
}

export interface GameHostingOptions {
    readonly openPortOrNone: ((request: HostedGameRequest) => Promise<OpenedPort>) | undefined;
    readonly startServer: (players: ServedPlayers, failed: (text: string) => void) => Promise<ServerWorld>;
    readonly notice: NetworkPlayNotice;
}

export const ALREADY_HOSTING = "this game already hosts one";
export const HOSTING_REFUSED = "only the owner's own editor page opens a port for players";
export const HOSTING_OUTSIDE_PLAY = "a game hosts only while it plays";
export const HOSTED_SERVER_LABEL = "Hosted server";

const STOPPED_WHILE_STARTING = "hosting was stopped while it started";
const ADDRESS_SEPARATOR = ", ";

export function portOpenedText({port, lanAddresses}: GameServerAddress): string {
    const joinedAt = lanAddresses.map(address => `${address}:${port}`).join(ADDRESS_SEPARATOR);
    return `Port ${port} is open: players can join the hosted game${joinedAt === "" ? "" : ` at ${joinedAt}`}`;
}

export function portClosedText(port: number): string {
    return `Port ${port} is closed: the hosted game ended`;
}

class HostedPlay {
    private opened: OpenedPort | undefined;
    private world: ServerWorld | undefined;
    private stopped = false;

    public constructor(private readonly options: GameHostingOptions, private readonly ended: () => void) {
    }

    public async start(port: number): Promise<GameServerAddress> {
        const open = this.options.openPortOrNone;
        if (open === undefined) throw new Error(HOSTING_REFUSED);
        const world = await this.options.startServer({
            port,
            openPort: async maxMessageBytes => this.adopt(await open({port, maxMessageBytes})),
            toPlayers: frames => this.opened?.send(frames),
        }, text => this.fail(text));
        this.world = world;
        const opened = this.opened;
        if (this.stopped || opened === undefined) {
            world.dispose();
            throw new Error(STOPPED_WHILE_STARTING);
        }
        world.events.onEvent(event => {
            if (event.kind === "console" && event.level === "error") this.options.notice("error", `${HOSTED_SERVER_LABEL}: ${event.text}`, event.stack);
        });
        opened.follow({received: frames => world.passFromPlayers(frames), ended: reason => this.fail(reason)});
        return opened.address;
    }

    public stop(): void {
        if (this.stopped) return;
        this.stopped = true;
        this.world?.dispose();
        const opened = this.opened;
        if (opened !== undefined) {
            opened.close();
            this.options.notice("info", portClosedText(opened.address.port));
        }
        this.ended();
    }

    private adopt(opened: OpenedPort): number {
        if (this.stopped) {
            opened.close();
            throw new Error(STOPPED_WHILE_STARTING);
        }
        this.opened = opened;
        this.options.notice("info", portOpenedText(opened.address));
        return opened.address.port;
    }

    private fail(text: string): void {
        if (this.stopped) return;
        this.options.notice("error", `${HOSTED_SERVER_LABEL} stopped: ${text}`);
        this.stop();
    }
}

export class GameHosting {
    private running: HostedPlay | undefined;
    private launch: number | undefined;
    private playing = false;

    public constructor(private readonly worker: ProjectWorker, private readonly options: GameHostingOptions) {
        worker.addEventListener("message", ({data}) => this.receive(data));
    }

    public follow(request: EditorRequest): void {
        if (request.op !== "setMode" && request.op !== "importSnapshot") return;
        if (request.mode === "edit") this.leavePlay();
        else this.playing = true;
    }

    public stop(): void {
        this.running?.stop();
    }

    private leavePlay(): void {
        this.playing = false;
        this.stop();
    }

    private receive(data: unknown): void {
        if (isEditorEventMessage(data) && isPlayStopped(data.event)) this.leavePlay();
        const request = hostingRequestOf(data);
        if (request?.kind === "askCanHost" && this.options.openPortOrNone !== undefined) this.answer({kind: "canHost"});
        else if (request?.kind === "start") void this.start(request.launch, request.port);
        else if (request?.kind === "stop" && request.launch === this.launch) this.stop();
    }

    private async start(launch: number, port: number): Promise<void> {
        const problem = this.running !== undefined ? ALREADY_HOSTING : this.playing ? undefined : HOSTING_OUTSIDE_PLAY;
        if (problem !== undefined) return this.answer({kind: "failed", launch, reason: problem});
        const play = this.running = new HostedPlay(this.options, () => {
            this.running = this.launch = undefined;
        });
        this.launch = launch;
        try {
            this.answer({kind: "started", launch, address: await play.start(port)});
        } catch (error) {
            play.stop();
            this.answer({kind: "failed", launch, reason: errorText(error)});
        }
    }

    private answer(answer: HostingAnswer): void {
        this.worker.postMessage(hostedGameMessage(answer));
    }
}
