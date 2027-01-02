import {MS_PER_SECOND} from "../math/units";
import {MalformedNetworkMessageError} from "./malformedNetworkMessageError";

export interface GameMessageShape<T> {
    read(data: unknown, place: string): T;

    write(value: T): unknown;
}

export interface GameMessageRules<T> {
    readonly number: number;
    readonly name: string;
    readonly shape: GameMessageShape<T>;
    readonly perSecond: number;
    readonly atOnce?: number;
    readonly maxBytes?: number;
}

export interface GameMessageKind<T> extends GameMessageRules<T> {
    readonly atOnce: number;
    readonly maxBytes: number;
}

export type GameMessageReceiver<Sender, T> = (value: T, sender: Sender) => void;

interface ReceivedKind<Sender> {
    readonly kind: GameMessageKind<unknown>;
    readonly receive: GameMessageReceiver<Sender, unknown>;
}

interface Bucket {
    left: number;
    filledMs: number;
}

const HIGHEST_GAME_NUMBER = 199;
const HIGHEST_NUMBER = 255;
const DEFAULT_MAX_BYTES = 256;
const FEWEST_AT_ONCE = 1;
const ONE_MESSAGE = 1;
const UTF8 = "utf-8";
const FATAL_ON_INVALID_UTF8 = {fatal: true};

export function gameMessage<T>(rules: GameMessageRules<T>): GameMessageKind<T> {
    return checkedGameMessage(rules, HIGHEST_GAME_NUMBER);
}

export function engineGameMessage<T>(rules: GameMessageRules<T>): GameMessageKind<T> {
    return checkedGameMessage(rules, HIGHEST_NUMBER);
}

function checkedGameMessage<T>(rules: GameMessageRules<T>, highestNumber: number): GameMessageKind<T> {
    const {number, name, perSecond, atOnce = Math.max(FEWEST_AT_ONCE, perSecond), maxBytes = DEFAULT_MAX_BYTES} = rules;
    if (!Number.isInteger(number) || number < 0 || number > highestNumber) throw new Error(`The game message "${name}" needs a whole number from 0 to ${highestNumber}, not ${number}`);
    if (!(perSecond > 0) || !(atOnce >= FEWEST_AT_ONCE)) throw new Error(`The game message "${name}" must allow some messages: perSecond above 0 and atOnce from ${FEWEST_AT_ONCE} up`);
    return {...rules, atOnce, maxBytes};
}

export class GameMessageAllowances {
    private readonly buckets = new Map<number, Bucket>();

    public constructor(private readonly nowMs: () => number) {
    }

    public takes({number, perSecond, atOnce}: GameMessageKind<unknown>): boolean {
        const nowMs = this.nowMs(), bucket = this.buckets.get(number) ?? {left: atOnce, filledMs: nowMs};
        bucket.left = Math.min(atOnce, bucket.left + (nowMs - bucket.filledMs) / MS_PER_SECOND * perSecond);
        bucket.filledMs = nowMs;
        this.buckets.set(number, bucket);
        if (bucket.left < ONE_MESSAGE) return false;
        bucket.left -= ONE_MESSAGE;
        return true;
    }
}

export function encodedGameMessage<T>({name, shape, maxBytes}: GameMessageKind<T>, value: T): Uint8Array {
    const payload = new TextEncoder().encode(JSON.stringify(shape.write(value)));
    if (payload.length > maxBytes) throw new Error(`The game message "${name}" takes ${payload.length} bytes, above its limit of ${maxBytes}`);
    return payload;
}

function decodedGameMessage({name, shape, maxBytes}: GameMessageKind<unknown>, payload: Uint8Array): unknown {
    if (payload.length > maxBytes) throw new MalformedNetworkMessageError(`the game message "${name}" takes ${payload.length} bytes, above its limit of ${maxBytes}`);
    try {
        return shape.read(JSON.parse(new TextDecoder(UTF8, FATAL_ON_INVALID_UTF8).decode(payload)), name);
    } catch {
        throw new MalformedNetworkMessageError(`the game message "${name}" does not have its shape`);
    }
}

export class GameMessageReceivers<Sender> {
    private readonly byNumber = new Map<number, ReceivedKind<Sender>>();

    public add<T>(kind: GameMessageKind<T>, receive: GameMessageReceiver<Sender, T>): void {
        const known = this.byNumber.get(kind.number);
        if (known !== undefined) throw new Error(`The game messages "${known.kind.name}" and "${kind.name}" both have the number ${kind.number}, or one of them is received twice`);
        this.byNumber.set(kind.number, {kind: kind as GameMessageKind<unknown>, receive: receive as GameMessageReceiver<Sender, unknown>});
    }

    public kindOf(number: number): GameMessageKind<unknown> | undefined {
        return this.byNumber.get(number)?.kind;
    }

    public deliver(number: number, payload: Uint8Array, sender: Sender): void {
        const {kind, receive} = this.byNumber.get(number)!;
        receive(decodedGameMessage(kind, payload), sender);
    }
}
