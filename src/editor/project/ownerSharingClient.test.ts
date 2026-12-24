import {errorText} from "../../engine/debugging/errorText";
import {expect, test} from "../../engine/testing/harness";
import type {HttpRequestInit} from "./httpFetch";
import {OWNER_KEY_OUTDATED, OwnerSharingClient, UNKNOWN_SHARING_ANSWER} from "./ownerSharingClient";
import {projectApiUrl} from "./projectServerApi";
import {OWNER_KEY_HEADER} from "./sharingApi";
import type {SharingState} from "./sharingApi";

const KEY = "owner-key";
const HTTP_OK = 200;
const HTTP_FORBIDDEN = 403;
const HTTP_CONFLICT = 409;
const NOT_SHARED: SharingState = {addresses: [], buildsAllowed: false, encrypted: false, runningOrNull: null};

interface Asked {
    readonly url: string;
    readonly init: HttpRequestInit | undefined;
}

function clientAnswered(status: number, body: unknown): {readonly client: OwnerSharingClient, readonly asked: readonly Asked[]} {
    const asked: Asked[] = [];
    const fetch = async (url: string, init?: HttpRequestInit) => {
        asked.push({url, init});
        return {ok: status === HTTP_OK, status, text: async () => JSON.stringify(body), arrayBuffer: async () => new ArrayBuffer(0)};
    };
    return {client: new OwnerSharingClient(fetch, KEY), asked};
}

function problemOf(answer: Promise<unknown>): Promise<string> {
    return answer.then(() => "", errorText);
}

test("asks for the sharing and changes it with the owner's key", async () => {
    const {client, asked} = clientAnswered(HTTP_OK, NOT_SHARED);
    expect([await client.state(), await client.change({action: "stop"})]).toEqual([NOT_SHARED, NOT_SHARED]);
    expect(asked.map(({url, init}) => [url, init?.method, init?.body, init?.headers?.[OWNER_KEY_HEADER]])).toEqual([
        [projectApiUrl("sharing"), undefined, undefined, KEY], [projectApiUrl("sharing"), "POST", JSON.stringify({action: "stop"}), KEY],
    ]);
});

test("says what to do when the server no longer takes the key, and passes on any other refusal", async () => {
    expect(await problemOf(clientAnswered(HTTP_FORBIDDEN, {error: "only the owner"}).client.state())).toBe(OWNER_KEY_OUTDATED);
    expect(await problemOf(clientAnswered(HTTP_CONFLICT, {error: "another project is shared"}).client.change({action: "stop"}))).toBe("another project is shared");
    expect(await problemOf(clientAnswered(HTTP_OK, {sharing: "yes"}).client.state())).toBe(UNKNOWN_SHARING_ANSWER);
});
