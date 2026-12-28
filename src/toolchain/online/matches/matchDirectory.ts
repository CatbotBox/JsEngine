import {MATCH_CODE_CHARACTERS, MATCH_CODE_LENGTH} from "../../../engine/coop";
import {MAX_MATCH_PLAYERS} from "./matchLimits";

export const SEAT_HOLD_MS = 10_000;
export const UNVISITED_MATCH_MS = 15_000;
export const EMPTY_MATCH_MS = 60_000;

const NEVER_MS = Number.POSITIVE_INFINITY;
const SEAT_BYTES = 16;
const HEXADECIMAL = "hex";
const PLAYING = "playing";

export type RandomBytes = (count: number) => Uint8Array;

export interface MatchKind {
    readonly game: string;
    readonly mode: string;
    readonly version: string;
}

interface Place {
    readonly clientOrNone: string | undefined;
    readonly playerNameOrNone: string | undefined;
    readonly heldUntilMsOrPlaying: number | typeof PLAYING;
}

export class Match implements MatchKind {
    public readonly game: string;
    public readonly mode: string;
    public readonly version: string;
    public readonly places = new Map<string, Place>();
    public closesAtMs = NEVER_MS;
    public isInDoubt = false;

    public constructor(public readonly code: string, {game, mode, version}: MatchKind) {
        this.game = game;
        this.mode = mode;
        this.version = version;
    }

    public get players(): number {
        return this.playerNames.length;
    }

    public get playerNames(): readonly (string | undefined)[] {
        return [...this.places.values()].filter(place => place.heldUntilMsOrPlaying === PLAYING).map(({playerNameOrNone}) => playerNameOrNone);
    }

    public get seats(): number {
        return this.taken - this.players;
    }

    public get taken(): number {
        return this.places.size;
    }

    public get isFull(): boolean {
        return this.taken >= MAX_MATCH_PLAYERS;
    }
}

export function secureRandomBytes(count: number): Uint8Array {
    return crypto.getRandomValues(new Uint8Array(count));
}

export class MatchDirectory {
    private readonly matches = new Map<string, Match>();

    public constructor(private readonly now: () => number, private readonly randomBytes: RandomBytes = secureRandomBytes) {
    }

    public open(kind: MatchKind): Match {
        const match = new Match(this.unusedCode(), kind);
        this.matches.set(match.code, match);
        return match;
    }

    public started(match: Match): void {
        match.closesAtMs = this.now() + UNVISITED_MATCH_MS;
    }

    public find({game, mode, version}: MatchKind): Match | undefined {
        this.forgetUnusedSeats();
        let fullest: Match | undefined;
        for (const match of this.matches.values()) {
            if (match.game !== game || match.mode !== mode || match.version !== version || match.isFull || !this.takesSeats(match)) continue;
            if (fullest === undefined || match.taken > fullest.taken) fullest = match;
        }
        return fullest;
    }

    public matchWith(game: string, code: string): Match | undefined {
        this.forgetUnusedSeats();
        const match = this.matches.get(code);
        return match?.game === game ? match : undefined;
    }

    public takesSeats(match: Match): boolean {
        return !match.isInDoubt && match.closesAtMs - this.now() >= SEAT_HOLD_MS;
    }

    public placesOf(client: string): number {
        this.forgetUnusedSeats();
        return [...this.matches.values()].flatMap(match => [...match.places.values()]).filter(place => place.clientOrNone === client).length;
    }

    public reserve(match: Match, clientOrNone: string | undefined, playerNameOrNone?: string): string {
        const seat = Buffer.from(this.randomBytes(SEAT_BYTES)).toString(HEXADECIMAL);
        match.places.set(seat, {clientOrNone, playerNameOrNone, heldUntilMsOrPlaying: NEVER_MS});
        return seat;
    }

    public startHold(match: Match, seat: string): void {
        const place = match.places.get(seat);
        if (place !== undefined) match.places.set(seat, {...place, heldUntilMsOrPlaying: this.now() + SEAT_HOLD_MS});
    }

    public take(match: Match, seat: string): boolean {
        this.forgetUnusedSeats();
        const place = match.places.get(seat);
        if (place === undefined || place.heldUntilMsOrPlaying === PLAYING) return false;
        match.places.delete(seat);
        match.places.set(seat, {...place, heldUntilMsOrPlaying: PLAYING});
        match.closesAtMs = NEVER_MS;
        return true;
    }

    public leave(match: Match, seat: string): void {
        if (match.places.delete(seat) && match.players === 0) match.closesAtMs = this.now() + EMPTY_MATCH_MS;
    }

    public remove(match: Match): void {
        this.matches.delete(match.code);
    }

    public sweep(): readonly Match[] {
        this.forgetUnusedSeats();
        const nowMs = this.now(), ended = [...this.matches.values()].filter(match => nowMs >= match.closesAtMs);
        for (const match of ended) this.remove(match);
        return ended;
    }

    private forgetUnusedSeats(): void {
        const nowMs = this.now();
        for (const {places} of this.matches.values()) {
            for (const [seat, {heldUntilMsOrPlaying: heldUntilMs}] of places) if (heldUntilMs !== PLAYING && nowMs >= heldUntilMs) places.delete(seat);
        }
    }

    private unusedCode(): string {
        for (;;) {
            const code = [...this.randomBytes(MATCH_CODE_LENGTH)].map(byte => MATCH_CODE_CHARACTERS[byte % MATCH_CODE_CHARACTERS.length]).join("");
            if (!this.matches.has(code)) return code;
        }
    }
}
