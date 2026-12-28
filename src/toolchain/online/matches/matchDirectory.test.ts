import {isMatchSeat, matchCodeFrom} from "../../../engine/coop";
import {beforeEach, describe, expect, test} from "../../../engine/testing/harness";
import {EMPTY_MATCH_MS, MatchDirectory, SEAT_HOLD_MS, UNVISITED_MATCH_MS} from "./matchDirectory";
import type {Match, MatchKind} from "./matchDirectory";

const KIND: MatchKind = {game: "tanks", mode: "coop", version: "a1b2"};
const CLIENT = "203.0.113.7";
const OTHER_CLIENT = "203.0.113.8";
const NOBODY_KNOWN = undefined;
const FIRST_BYTE = 0;
const SECOND_BYTE = 33;

let nowMs: number;
let directory: MatchDirectory;

function startedMatch(kind: Partial<MatchKind> = {}): Match {
    const match = directory.open({...KIND, ...kind});
    directory.started(match);
    return match;
}

function heldSeat(match: Match, client: string | undefined = NOBODY_KNOWN): string {
    const seat = directory.reserve(match, client);
    directory.startHold(match, seat);
    return seat;
}

function player(match: Match, client: string | undefined = NOBODY_KNOWN): string {
    const seat = heldSeat(match, client);
    if (!directory.take(match, seat)) throw new Error("the seat was not taken");
    return seat;
}

function fill(match: Match, players: number): void {
    for (let count = 0; count < players; count++) player(match);
}

describe("the directory of matches", () => {
    beforeEach(() => {
        nowMs = 1000;
        directory = new MatchDirectory(() => nowMs);
    });

    test("names the players who are playing, in the order in which they joined", () => {
        const match = startedMatch(), seats = ["Mia", undefined, "Tom", "Ida"].map(name => directory.reserve(match, NOBODY_KNOWN, name));
        for (const seat of seats) directory.startHold(match, seat);
        expect(match.playerNames).toEqual([]);
        for (const index of [2, 1, 0]) directory.take(match, seats[index]);
        expect(match.playerNames).toEqual(["Tom", undefined, "Mia"]);
        directory.leave(match, seats[2]);
        expect(match.playerNames).toEqual([undefined, "Mia"]);
    });

    test("gives codes and seats that the page accepts, all of them different", () => {
        const matches = Array.from({length: 50}, () => startedMatch()), seats = matches.map(match => heldSeat(match));
        expect(matches.every(({code}) => matchCodeFrom(code) === code)).toBe(true);
        expect(seats.every(isMatchSeat)).toBe(true);
        expect([new Set(matches.map(({code}) => code)).size, new Set(seats).size]).toEqual([matches.length, seats.length]);
    });

    test("never gives a code that is in use", () => {
        const bytes = [FIRST_BYTE, FIRST_BYTE, SECOND_BYTE], codes = new MatchDirectory(() => nowMs, count => new Uint8Array(count).fill(bytes.shift()!));
        expect([codes.open(KIND).code, codes.open(KIND).code]).toEqual(["222222", "333333"]);
    });

    test("finds the fullest match with a free place, of the same game, mode and version", () => {
        const [quiet, busy, full] = [startedMatch(), startedMatch(), startedMatch()];
        fill(quiet, 1);
        fill(busy, 2);
        fill(full, 4);
        expect(directory.find(KIND)).toBe(busy);
        for (const other of [{game: "swarm"}, {mode: "versus"}, {mode: ""}, {version: "c3d4"}]) expect([other, directory.find({...KIND, ...other})]).toEqual([other, undefined]);
        directory.remove(busy);
        expect(directory.find(KIND)).toBe(quiet);
    });

    test("counts held seats as players until they lapse", () => {
        const match = startedMatch();
        fill(match, 2);
        heldSeat(match);
        nowMs += SEAT_HOLD_MS / 2;
        heldSeat(match);
        expect([match.players, match.seats, match.isFull, directory.find(KIND)]).toEqual([2, 2, true, undefined]);
        nowMs += SEAT_HOLD_MS / 2;
        expect([directory.find(KIND), match.players, match.seats, match.isFull]).toEqual([match, 2, 1, false]);
    });

    test("turns a seat into a player once, and only in its own match", () => {
        const match = startedMatch(), other = startedMatch(), seat = heldSeat(match);
        expect(directory.take(other, seat)).toBe(false);
        expect([directory.take(match, seat), directory.take(match, seat)]).toEqual([true, false]);
        expect(directory.take(match, "0".repeat(seat.length))).toBe(false);
        directory.leave(match, seat);
        expect([directory.take(match, seat), match.players]).toEqual([false, 0]);
    });

    test("holds a seat from the moment its answer is sent", () => {
        const match = directory.open(KIND), seat = directory.reserve(match, NOBODY_KNOWN);
        nowMs += SEAT_HOLD_MS * 2;
        expect(match.seats).toBe(1);
        directory.started(match);
        directory.startHold(match, seat);
        nowMs += SEAT_HOLD_MS - 1;
        expect(directory.take(match, seat)).toBe(true);
        const late = heldSeat(match);
        nowMs += SEAT_HOLD_MS;
        expect(directory.take(match, late)).toBe(false);
    });

    test("closes a match nobody came to, also when its seats are asked for again and again", () => {
        const match = startedMatch();
        for (let waitedMs = 0; waitedMs < UNVISITED_MATCH_MS; waitedMs += 1000) {
            expect(directory.sweep()).toEqual([]);
            if (directory.find(KIND) !== undefined) heldSeat(match);
            nowMs += 1000;
        }
        expect([match.seats, directory.sweep(), directory.matchWith(KIND.game, match.code)]).toEqual([0, [match], undefined]);
    });

    test("closes a match a minute after its last player left, unless somebody comes back", () => {
        const match = startedMatch(), [first, second] = [player(match), player(match)];
        nowMs += EMPTY_MATCH_MS * 10;
        expect(directory.sweep()).toEqual([]);
        directory.leave(match, first);
        nowMs += EMPTY_MATCH_MS * 10;
        expect(directory.sweep()).toEqual([]);
        directory.leave(match, second);
        nowMs += EMPTY_MATCH_MS / 2;
        const returned = player(match);
        nowMs += EMPTY_MATCH_MS;
        expect(directory.sweep()).toEqual([]);
        directory.leave(match, returned);
        nowMs += EMPTY_MATCH_MS - 1;
        expect(directory.sweep()).toEqual([]);
        nowMs++;
        expect(directory.sweep()).toEqual([match]);
    });

    test("gives no seat that would outlast its match", () => {
        const match = startedMatch();
        directory.leave(match, player(match));
        nowMs += EMPTY_MATCH_MS - SEAT_HOLD_MS;
        expect([directory.takesSeats(match), directory.find(KIND)]).toEqual([true, match]);
        nowMs++;
        expect([directory.takesSeats(match), directory.find(KIND), directory.matchWith(KIND.game, match.code)]).toEqual([false, undefined, match]);
    });

    test("gives no seat in a match in doubt, and keeps those it gave", () => {
        const match = startedMatch(), seat = heldSeat(match);
        match.isInDoubt = true;
        expect([directory.takesSeats(match), directory.find(KIND), directory.take(match, seat)]).toEqual([false, undefined, true]);
        match.isInDoubt = false;
        expect([directory.takesSeats(match), directory.find(KIND)]).toEqual([true, match]);
    });

    test("does not count a player who leaves twice", () => {
        const match = startedMatch(), seat = player(match);
        fill(match, 1);
        directory.leave(match, seat);
        directory.leave(match, seat);
        expect(match.players).toBe(1);
    });

    test("finds a match by its code within its own game only", () => {
        const match = startedMatch();
        expect([directory.matchWith("tanks", match.code), directory.matchWith("swarm", match.code), directory.matchWith("tanks", "ZZZZZZ")]).toEqual([match, undefined, undefined]);
    });

    test("counts the seats and players of a client over all matches", () => {
        const first = startedMatch(), second = startedMatch({game: "swarm"}), playing = player(first, CLIENT);
        heldSeat(second, CLIENT);
        heldSeat(second, OTHER_CLIENT);
        heldSeat(second);
        expect([directory.placesOf(CLIENT), directory.placesOf(OTHER_CLIENT)]).toEqual([2, 1]);
        nowMs += SEAT_HOLD_MS;
        expect([directory.placesOf(CLIENT), directory.placesOf(OTHER_CLIENT)]).toEqual([1, 0]);
        directory.leave(first, playing);
        expect(directory.placesOf(CLIENT)).toBe(0);
    });
});
