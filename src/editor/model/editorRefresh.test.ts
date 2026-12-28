import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import type {Entity} from "../../engine/core";
import type {EditorRequest, EntityListChanges} from "../editorProtocol";
import {EditorClientClosedError, EditorRequestTimeoutError} from "./editorClient";
import {EditorRefresh} from "./editorRefresh";
import type {EditorRefreshTarget} from "./editorRefresh";
import type {EditorRequester} from "./undoStack";

const SELECTED = 5 as Entity;
const TIMEOUT_MS = 60_000;
const NO_CHANGES: EntityListChanges = {listing: 1, complete: false, changed: [], removed: []};

function targetOf(client: EditorRequester, outcome: string[]): EditorRefreshTarget {
    return {
        client: () => client,
        selection: () => [SELECTED],
        wantsEntitySystems: () => false,
        instanceRootOf: () => undefined,
        showListing: () => outcome.push("listing"),
        showSelectionDetails: () => outcome.push("details"),
        dropMissingFromSelection: () => outcome.push("dropped"),
        reportError: error => outcome.push(`error ${error instanceof Error ? error.name : ""}`),
        sessionClosed: () => outcome.push("closed"),
    };
}

describe("EditorRefresh", () => {
    test("a connection that closes while the entities and the selection are read ends the session once, without an error, and nothing is read after", async () => {
        const requests: string[] = [], outcome: string[] = [];
        const closeConnection: (() => void)[] = [];
        const client = {
            request: ({op}: EditorRequest) => {
                requests.push(op);
                return new Promise((_, reject) => closeConnection.push(() => reject(new EditorClientClosedError(op))));
            },
        } as unknown as EditorRequester;
        const refresh = new EditorRefresh(targetOf(client, outcome));
        refresh.start();
        expect(requests).toEqual(["listEntityChanges", "getEntity"]);
        for (const close of closeConnection) close();
        await nextTask();
        refresh.refreshAll();
        expect([outcome, requests.length]).toEqual([["closed"], 2]);
    });

    test("a game that does not answer is reported once for each time it hangs", async () => {
        const outcome: string[] = [];
        let hangs = true;
        const client = {
            request: ({op}: EditorRequest) => hangs ? Promise.reject(new EditorRequestTimeoutError(op, TIMEOUT_MS)) : Promise.resolve(op === "listEntityChanges" ? NO_CHANGES : {}),
        } as unknown as EditorRequester;
        const refresh = new EditorRefresh(targetOf(client, outcome)), polled = async (): Promise<readonly string[]> => {
            refresh.refreshAll();
            await nextTask();
            return outcome.splice(0);
        };
        expect([await polled(), await polled()]).toEqual([["error EditorRequestTimeoutError"], []]);
        hangs = false;
        expect(await polled()).toEqual(["listing", "details"]);
        hangs = true;
        expect([await polled(), await polled()]).toEqual([["error EditorRequestTimeoutError"], []]);
    });

    test("what a replaced world still answers is dropped, also that it closed", async () => {
        const outcome: string[] = [], lateAnswers: (() => void)[] = [];
        let replaced = false;
        const client = {
            request: ({op}: EditorRequest) => replaced ? Promise.resolve(op === "listEntityChanges" ? NO_CHANGES : {}) : new Promise((resolve, reject) => {
                lateAnswers.push(() => op === "listEntityChanges" ? resolve(NO_CHANGES) : reject(new EditorClientClosedError(op)));
            }),
        } as unknown as EditorRequester;
        const refresh = new EditorRefresh(targetOf(client, outcome));
        refresh.refreshAll();
        replaced = true;
        refresh.worldReplaced();
        for (const answer of lateAnswers) answer();
        await nextTask();
        expect(outcome).toEqual([]);
        refresh.refreshAll();
        await nextTask();
        expect(outcome).toEqual(["listing", "details"]);
    });
});
