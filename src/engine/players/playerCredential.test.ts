import {describe, expect, test} from "../testing/harness";
import {firstPlayerIdOf, hexOf, playerCredentialFor, playerProofOf, playerTagOf, provesPlayer, randomBytes, sameBytes, serverNameOf} from "./playerCredential";

const KEY = Uint8Array.from({length: 16}, (_, index) => index);
const SERVER = "wss://games.example.test/underground/play";

describe("what a player shows a server", () => {
    test("depends on the key and on the server, not on the path or the writing of its address", () => {
        const tags = [SERVER, "wss://GAMES.example.test:443/other?x=1", "ws://games.example.test", "wss://games.example.test:444", "wss://games.example.test.evil.test"].map(url => hexOf(playerCredentialFor(KEY, url).tag));
        expect([tags[0] === tags[1], new Set(tags).size]).toEqual([true, 4]);
        expect(serverNameOf(SERVER)).toBe("wss://games.example.test");
        expect(hexOf(playerCredentialFor(randomBytes(16), SERVER).tag) === tags[0]).toBe(false);
    });

    test("proves the key for one challenge only, and no changed bit passes", () => {
        const credential = playerCredentialFor(KEY, SERVER), nonce = randomBytes(16), proof = playerProofOf(credential, nonce);
        expect(provesPlayer(proof, credential.verifier, nonce)).toBe(true);
        expect(provesPlayer(proof, credential.verifier, randomBytes(16))).toBe(false);
        for (let bit = 0; bit < proof.length * 8; bit++) {
            const changed = proof.slice();
            changed[bit >> 3] ^= 1 << (bit & 7);
            expect(provesPlayer(changed, credential.verifier, nonce)).toBe(false);
        }
        for (const length of [0, 31, 33]) expect(provesPlayer(new Uint8Array(length), credential.verifier, nonce)).toBe(false);
        expect([hexOf(proof).includes(hexOf(credential.secret)), sameBytes(playerTagOf(credential.verifier), credential.tag)]).toEqual([false, true]);
    });

    test("gives each player an id of its own that stays the same between versions", () => {
        const {tag} = playerCredentialFor(KEY, SERVER);
        expect(firstPlayerIdOf(tag)).toBe(firstPlayerIdOf(tag.slice()));
        expect([hexOf(tag), firstPlayerIdOf(tag)]).toEqual(["5b8cd6fe02a5420307642884cf28785e", "fpyhzfhywaj3x7aqercd30cxsm"]);
        expect(new Set(Array.from({length: 500}, () => firstPlayerIdOf(randomBytes(16)))).size).toBe(500);
    });
});
