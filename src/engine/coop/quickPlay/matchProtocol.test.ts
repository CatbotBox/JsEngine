import {PLAYER_NAME_MAX_CHARACTERS} from "../../online/playerName";
import {describe, expect, test} from "../../testing/harness";
import {
    inviteRequestFrom, isMatchMode, isMatchSeat, isMatchVersion, MATCH_CODE_CHARACTERS, MATCH_CODE_LENGTH, matchCodeFrom, matchesOfferFrom, matchesPath, matchPath, matchPlayPath, MatchRefusal,
    matchRefusalFrom, matchRequestFrom, matchSeatFrom, MAX_MATCH_BODY_BYTES,
} from "./matchProtocol";
import {SEAT, VERSION} from "./matchTestRig";

const NOT_RECORDS: readonly unknown[] = [undefined, null, "yes", 5, []];
const LONGEST_MODE = "a".repeat(24);
const LONGEST_NAME = "\u1E9E".repeat(PLAYER_NAME_MAX_CHARACTERS);
const LONGEST_VERSION = "f".repeat(64);
const FIRST_PRINTABLE_CODE = 0x20;
const DELETE_CODE = 0x7f;
const PRINTABLE = Array.from({length: DELETE_CODE - FIRST_PRINTABLE_CODE}, (_, index) => String.fromCharCode(FIRST_PRINTABLE_CODE + index));

function refusedBy(read: (data: unknown) => unknown, ...others: readonly unknown[]): void {
    const wrong = [...NOT_RECORDS, {}, ...others];
    expect(wrong.map(read)).toEqual(wrong.map(() => undefined));
}

describe("the match protocol", () => {
    test("names the addresses of a game's matches", () => {
        expect([matchesPath("swarm"), matchPath("swarm", SEAT.code), matchPlayPath("swarm", SEAT.code, SEAT.seat)])
            .toEqual(["__online/swarm/matches", "__online/swarm/matches/K7QX2M", `__online/swarm/matches/K7QX2M/play?seat=${SEAT.seat}`]);
    });

    test("reads a code in capitals and small letters, of the characters that can't be mistaken", () => {
        expect(["k7qx2m", "K7QX2M", "k7Qx2M"].map(matchCodeFrom)).toEqual([SEAT.code, SEAT.code, SEAT.code]);
        const readable = PRINTABLE.filter(character => matchCodeFrom(character.repeat(MATCH_CODE_LENGTH)) !== undefined);
        expect(readable.filter(character => character === character.toUpperCase()).join("")).toBe(MATCH_CODE_CHARACTERS);
        refusedBy(matchCodeFrom, "", "K7QX2", "K7QX2MM", " K7QX2M", "K7QX2M\n", "K7QX2\u017f", "\u00dfK7QX", "../../");
    });

    test("takes seats, modes and versions of the agreed form only", () => {
        expect([SEAT.seat, SEAT.seat.toUpperCase(), SEAT.seat.slice(1), `${SEAT.seat}0`, 5].map(isMatchSeat)).toEqual([true, false, false, false, false]);
        expect(["", "coop", "co-op-2", LONGEST_MODE, `${LONGEST_MODE}a`, "Coop", "a b", undefined].map(isMatchMode)).toEqual([true, true, true, true, false, false, false, false]);
        expect(["1", LONGEST_VERSION, "", `${LONGEST_VERSION}f`, "1.0", "A1", 1].map(isMatchVersion)).toEqual([true, true, false, false, false, false, false]);
    });

    test("reads an offer only with a version", () => {
        expect(matchesOfferFrom({version: VERSION, more: 1})).toEqual({version: VERSION});
        refusedBy(matchesOfferFrom, {version: 1}, {version: ""}, {version: "<b>"});
    });

    test("reads requests for a match and for an invite, the longest within the body's limit", () => {
        expect([matchRequestFrom({mode: "", version: VERSION}), inviteRequestFrom({version: VERSION, mode: 5})]).toEqual([{mode: "", version: VERSION}, {version: VERSION}]);
        refusedBy(matchRequestFrom, {version: VERSION}, {mode: "coop"}, {mode: "Coop", version: VERSION}, {mode: 1, version: VERSION});
        refusedBy(inviteRequestFrom, {version: "?"});
        const longest = {mode: LONGEST_MODE, version: LONGEST_VERSION, name: LONGEST_NAME};
        expect([matchRequestFrom(longest), new TextEncoder().encode(JSON.stringify(longest)).length <= MAX_MATCH_BODY_BYTES]).toEqual([longest, true]);
    });

    test("cleans the player's name in a request, and goes on without one that can't be used", () => {
        expect([matchRequestFrom({mode: "", version: VERSION, name: " <Mia>, Tom "}), inviteRequestFrom({version: VERSION, name: "Mia"})]).toEqual([{mode: "", version: VERSION, name: "Mia Tom"}, {version: VERSION, name: "Mia"}]);
        for (const name of ["", "...", 5, null, ["Mia"], {}]) expect([JSON.stringify(inviteRequestFrom({version: VERSION, name})), matchRequestFrom({mode: "", version: VERSION, name})?.name]).toEqual([JSON.stringify({version: VERSION}), undefined]);
    });

    test("reads a seat only when every part of it is usable", () => {
        expect(matchSeatFrom({...SEAT, code: "k7qx2m", more: 1})).toEqual(SEAT);
        refusedBy(matchSeatFrom, {...SEAT, code: "K7QX2/"}, {...SEAT, seat: "&seat=1"}, {...SEAT, mode: undefined}, {...SEAT, mode: "<b>"});
    });

    test("reads the reason of a refusal, and none it doesn't know", () => {
        const reasons = Object.values(MatchRefusal);
        expect(reasons.map(reason => matchRefusalFrom({error: "No.", reason}))).toEqual(reasons);
        refusedBy(matchRefusalFrom, {error: "No."}, {reason: "toString"}, {reason: 409});
    });
});
