import {matchesPath, matchPath, matchPlayPath} from "../../src/engine/coop";
import type {MatchSeat} from "../../src/engine/coop";
import {waitUntil} from "./waiting";

const LOOPBACK = "127.0.0.1";
const JSON_TYPE = "application/json";
const DEFAULT_MODE = "coop";
const NO_HEADERS: HeaderValues = {};

export type HeaderValues = Readonly<Record<string, string>>;

export interface MatchAnswer {
    readonly status: number;
    readonly reason: string | undefined;
    readonly retryAfterSeconds: number;
    readonly seatOrNone: MatchSeat | undefined;
}

export interface MatchWish {
    readonly mode?: string;
    readonly version?: string;
    readonly name?: string;
}

export class MatchVisitorSocket {
    public readonly messages: Uint8Array[] = [];
    public closeCode: number | undefined;
    public isOpen = false;
    public hasEnded = false;
    private readonly socket: WebSocket;

    public constructor(url: string, headers: HeaderValues) {
        const socket = new WebSocket(url, {headers} as unknown as string[]);
        socket.binaryType = "arraybuffer";
        socket.onopen = () => this.isOpen = true;
        socket.onmessage = ({data}) => this.messages.push(new Uint8Array(data as ArrayBuffer));
        socket.onclose = ({code}) => {
            this.closeCode = code;
            this.hasEnded = true;
        };
        socket.onerror = () => this.hasEnded ||= !this.isOpen;
        this.socket = socket;
    }

    public send(...bytes: readonly number[]): void {
        this.sendAll(Uint8Array.from(bytes));
    }

    public sendAll(message: Uint8Array | string): void {
        this.socket.send(message as string);
    }

    public async answerTo(deadlineMs: number, ...bytes: readonly number[]): Promise<Uint8Array | undefined> {
        const before = this.messages.length;
        this.send(...bytes);
        return await waitUntil(() => this.messages.length > before, deadlineMs) ? this.messages[before] : undefined;
    }

    public leave(): void {
        this.socket.close();
    }
}

export class MatchVisitor {
    private readonly versions = new Map<string, string>();

    public constructor(private readonly port: number, private readonly origin: string = `http://${LOOPBACK}:${port}`, private readonly headers: HeaderValues = NO_HEADERS) {
    }

    public async open(game: string): Promise<string | undefined> {
        const answer = await fetch(this.addressOf(matchesPath(game)), {headers: this.headers});
        if (!answer.ok) return undefined;
        const {version} = await answer.json() as {readonly version: string};
        this.versions.set(game, version);
        return version;
    }

    public quickPlay(game: string, wish: MatchWish = {}): Promise<MatchAnswer> {
        return this.ask(game, matchesPath(game), {mode: DEFAULT_MODE, ...wish});
    }

    public accept(game: string, code: string, wish: MatchWish = {}): Promise<MatchAnswer> {
        return this.ask(game, matchPath(game, code), wish);
    }

    public connect(game: string, seat: MatchSeat): MatchVisitorSocket {
        return new MatchVisitorSocket(`ws://${LOOPBACK}:${this.port}/${matchPlayPath(game, seat.code, seat.seat)}`, {Origin: this.origin, ...this.headers});
    }

    public async play(game: string, deadlineMs: number, wish: MatchWish = {}): Promise<{readonly socket: MatchVisitorSocket, readonly seat: MatchSeat}> {
        const {status, reason, seatOrNone: seat} = await this.quickPlay(game, wish);
        if (seat === undefined) throw new Error(`${game} was refused with ${status} ${reason}`);
        const socket = this.connect(game, seat);
        if (!await waitUntil(() => socket.isOpen, deadlineMs)) throw new Error(`the socket of ${game} did not open (${socket.closeCode})`);
        return {socket, seat};
    }

    private addressOf(path: string): string {
        return `http://${LOOPBACK}:${this.port}/${path}`;
    }

    private async ask(game: string, path: string, wish: MatchWish): Promise<MatchAnswer> {
        const version = wish.version ?? this.versions.get(game) ?? await this.open(game);
        const answer = await fetch(this.addressOf(path), {method: "POST", headers: {"Content-Type": JSON_TYPE, Origin: this.origin, ...this.headers}, body: JSON.stringify({...wish, version})});
        const data = await answer.json() as MatchSeat & {readonly reason?: string};
        return {status: answer.status, reason: data.reason, retryAfterSeconds: Number(answer.headers.get("retry-after") ?? 0), seatOrNone: answer.ok ? data : undefined};
    }
}
