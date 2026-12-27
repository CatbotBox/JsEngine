import {randomBytes} from "crypto";
import type {NetworkListener, NetworkTransportConnection, NetworkTransportHandlers} from "../../engine/network";
import {lanIpv4Addresses, webSocketServerTransport} from "../../hosts/server";
import {errorText} from "../../engine/debugging/errorText";
import {FRAMES_BATCH_QUERY_PARAMETER, framesBatchOf, HOSTED_GAME_QUERY_PARAMETER, MAX_FRAMES_REQUEST_BYTES, MAX_PLAYER_FRAME_BYTES} from "../project/hostedGameApi";
import type {HostedGameRequest, OpenedHostedGame} from "../project/hostedGameApi";
import {playerFrame, PlayerFrameKind, playerFrameOf, readAmountOf} from "../project/playerFrames";
import type {PlayerFrame, ReadAmount} from "../project/playerFrames";
import {streamedFrame, StreamedFrameReader} from "../project/streamedFrames";
import {HttpError} from "./httpError";
import {requestBytesWithin} from "./requestBodies";

export interface HostedGameLimits {
    readonly maxPlayers: number;
    readonly maxUnreadMessages: number;
    readonly keepAliveMs: number;
}

export const HOSTED_GAME_LIMITS: HostedGameLimits = {maxPlayers: 32, maxUnreadMessages: 2_000, keepAliveMs: 30_000};
export const UNKNOWN_HOSTED_GAME = "this hosted game ended";
export const BATCH_NEEDED = "messages to the players of a hosted game need the number of their batch";
export const MALFORMED_PLAYER_FRAME = "a frame for the players of a hosted game has an unknown shape";

const UNREAD_MAX_SIZE_MESSAGES = 4;
const ID_BYTES = 16;
const FIRST_PLAYER = 1;
const NOTHING_UNREAD = 0;
const NO_BATCH = 0;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const KEEP_ALIVE_FRAME = streamedFrame(new Uint8Array(0));
const STREAM_HEADERS: Readonly<Record<string, string>> = {"Content-Type": "application/octet-stream", "Cache-Control": "no-cache, no-store"};

class RelayedPlayer implements NetworkTransportHandlers {
    private unreadMessages = NOTHING_UNREAD;
    private unreadBytes = NOTHING_UNREAD;
    private left = false;

    public constructor(public readonly id: number, public readonly connection: NetworkTransportConnection, private readonly game: HostedGame) {
    }

    public opened(): void {
        if (this.game.takesPlayer(this)) this.game.tell(playerFrame(PlayerFrameKind.Joined, this.id));
        else this.connection.close();
    }

    public received(message: Uint8Array): void {
        if (this.left || !this.game.has(this)) return;
        this.unreadMessages++;
        this.unreadBytes += message.length;
        if (this.game.allowsUnread(this.unreadMessages, this.unreadBytes)) this.game.tell(playerFrame(PlayerFrameKind.Message, this.id, message));
        else this.drop();
    }

    public closed(): void {
        this.leave();
    }

    public read({messages, bytes}: ReadAmount): void {
        this.unreadMessages = Math.max(NOTHING_UNREAD, this.unreadMessages - messages);
        this.unreadBytes = Math.max(NOTHING_UNREAD, this.unreadBytes - bytes);
    }

    public drop(): void {
        this.connection.close();
        this.leave();
    }

    private leave(): void {
        if (this.left) return;
        this.left = true;
        this.game.playerLeft(this);
    }
}

class HostedGame {
    public readonly id = randomBytes(ID_BYTES).toString("hex");
    public readonly stream: ReadableStream<Uint8Array>;
    private controller!: ReadableStreamDefaultController<Uint8Array>;
    private listener: NetworkListener | undefined;
    private readonly players = new Map<number, RelayedPlayer>();
    private readonly keepAlive: ReturnType<typeof setInterval>;
    private nextPlayer = FIRST_PLAYER;
    private deliveredBatch = NO_BATCH;
    private ended = false;

    public constructor(private readonly maxMessageBytes: number, private readonly limits: HostedGameLimits, private readonly gone: () => void) {
        this.stream = new ReadableStream<Uint8Array>({
            start: controller => {
                this.controller = controller;
            },
            cancel: () => this.finish(),
        });
        this.keepAlive = setInterval(() => this.tell(KEEP_ALIVE_FRAME), limits.keepAliveMs);
    }

    public async listen(port: number): Promise<number> {
        const transport = await webSocketServerTransport(port, {maxMessageBytes: this.maxMessageBytes});
        const listener = this.listener = transport.listen(port, connection => new RelayedPlayer(this.nextPlayer++, connection, this));
        if (this.ended) listener.close();
        return listener.port;
    }

    public takesPlayer(player: RelayedPlayer): boolean {
        if (this.ended || this.players.size >= this.limits.maxPlayers) return false;
        this.players.set(player.id, player);
        return true;
    }

    public has(player: RelayedPlayer): boolean {
        return this.players.has(player.id);
    }

    public allowsUnread(messages: number, bytes: number): boolean {
        return messages <= this.limits.maxUnreadMessages && bytes <= this.maxMessageBytes * UNREAD_MAX_SIZE_MESSAGES;
    }

    public playerLeft(player: RelayedPlayer): void {
        if (this.players.delete(player.id)) this.tell(playerFrame(PlayerFrameKind.Left, player.id));
    }

    public tell(frame: Uint8Array): void {
        if (!this.ended) this.controller.enqueue(frame);
    }

    public deliverBatch(batch: number, frames: readonly PlayerFrame[]): void {
        if (batch <= this.deliveredBatch) return;
        this.deliveredBatch = batch;
        for (const frame of frames) this.deliver(frame);
    }

    private deliver(frame: PlayerFrame): void {
        const player = this.players.get(frame.player);
        if (frame.kind === PlayerFrameKind.Message) player?.connection.send(frame.bytes);
        else if (frame.kind === PlayerFrameKind.Left) player?.drop();
        else if (frame.kind === PlayerFrameKind.Read) player?.read(readAmountOf(frame));
    }

    public end(): void {
        if (this.ended) return;
        this.finish();
        this.controller.close();
    }

    private finish(): void {
        if (this.ended) return;
        this.ended = true;
        clearInterval(this.keepAlive);
        this.players.clear();
        this.listener?.close();
        this.gone();
    }
}

export class HostedGames {
    private readonly games = new Map<string, HostedGame>();

    public constructor(private readonly limits: HostedGameLimits = HOSTED_GAME_LIMITS) {
    }

    public get count(): number {
        return this.games.size;
    }

    public async open(request: Request, {port, maxMessageBytes}: HostedGameRequest, headers: Readonly<Record<string, string>>): Promise<Response> {
        const game: HostedGame = new HostedGame(maxMessageBytes, this.limits, () => this.games.delete(game.id));
        this.games.set(game.id, game);
        request.signal.addEventListener("abort", () => game.end());
        try {
            const opened: OpenedHostedGame = {id: game.id, port: await game.listen(port), lanAddresses: lanIpv4Addresses()};
            game.tell(streamedFrame(new TextEncoder().encode(JSON.stringify(opened))));
        } catch (error) {
            game.end();
            throw new HttpError(HTTP_CONFLICT, errorText(error));
        }
        return new Response(game.stream, {headers: {...headers, ...STREAM_HEADERS}});
    }

    public async deliver(request: Request): Promise<void> {
        const {searchParams} = new URL(request.url), game = this.games.get(searchParams.get(HOSTED_GAME_QUERY_PARAMETER) ?? "");
        if (game === undefined) throw new HttpError(HTTP_NOT_FOUND, UNKNOWN_HOSTED_GAME);
        const batch = framesBatchOf(searchParams.get(FRAMES_BATCH_QUERY_PARAMETER));
        if (batch === undefined) throw new HttpError(HTTP_BAD_REQUEST, BATCH_NEEDED);
        const payloads = new StreamedFrameReader(MAX_PLAYER_FRAME_BYTES).push(await requestBytesWithin(request, {maxBytes: MAX_FRAMES_REQUEST_BYTES}));
        const frames = payloads.map(playerFrameOf).filter(frame => frame !== undefined);
        if (frames.length < payloads.length) throw new HttpError(HTTP_BAD_REQUEST, MALFORMED_PLAYER_FRAME);
        game.deliverBatch(batch, frames);
    }

    public close(): void {
        for (const game of [...this.games.values()]) game.end();
    }
}
