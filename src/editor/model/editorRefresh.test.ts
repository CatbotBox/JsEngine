import {describe, expect, test} from "../../engine/testing/harness";
import {nextTask} from "../../engine/testing/promises";
import type {Entity} from "../../engine/core";
import type {EditorRequest} from "../editorProtocol";
import {EditorClientClosedError} from "./editorClient";
import {EditorRefresh} from "./editorRefresh";
import type {EditorRefreshTarget} from "./editorRefresh";
import type {EditorRequester} from "./undoStack";

const SELECTED = 5 as Entity;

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
        const target: EditorRefreshTarget = {
            client: () => client,
            selection: () => [SELECTED],
            wantsEntitySystems: () => false,
            instanceRootOf: () => undefined,
            showListing: () => outcome.push("listing"),
            showSelectionDetails: () => outcome.push("details"),
            dropMissingFromSelection: () => outcome.push("dropped"),
            reportError: () => outcome.push("error"),
            sessionClosed: () => outcome.push("closed"),
        };
        const refresh = new EditorRefresh(target);
        refresh.start();
        expect(requests).toEqual(["listEntityChanges", "getEntity"]);
        for (const close of closeConnection) close();
        await nextTask();
        refresh.refreshAll();
        expect([outcome, requests.length]).toEqual([["closed"], 2]);
    });
});
