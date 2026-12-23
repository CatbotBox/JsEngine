import {describe, expect, test} from "../../engine/testing/harness";
import type {ServerConnection, ServerConnectionListener} from "../project/serverEvents";
import {ProjectServerReturn} from "./projectServerReturn";
import type {ServerTrouble} from "./projectServerReturn";

const UNREACHABLE: ServerConnection = {kind: "unreachable"};
const FIRST_OPENED: ServerConnection = {kind: "open", reopened: false};
const REOPENED: ServerConnection = {kind: "open", reopened: true};

function refused(status: number): ServerConnection {
    return {kind: "refused", status};
}

function fixture(openAgain: () => Promise<void> = () => Promise.resolve()) {
    let listener: ServerConnectionListener | undefined;
    const calls: string[] = [];
    const events = {
        onConnection: (added: ServerConnectionListener) => {
            listener = added;
            return () => listener = undefined;
        },
    };
    const returning = new ProjectServerReturn(events, {
        openAgain: () => {
            calls.push("openAgain");
            return openAgain();
        },
        returned: () => {
            calls.push("returned");
            return Promise.resolve();
        },
        changed: () => calls.push("changed"),
    });
    const after = async (connection: ServerConnection): Promise<ServerTrouble | undefined> => {
        await listener?.(connection);
        return returning.trouble;
    };
    return {returning, calls, after};
}

describe("an editor whose project server goes away and comes back", () => {
    test("says why it cannot go on, once for each reason, and nothing once the server answers", async () => {
        const {after, calls} = fixture();
        expect(await after(FIRST_OPENED)).toBeUndefined();
        expect([await after(UNREACHABLE), await after(UNREACHABLE), await after(refused(502))]).toEqual(["away", "away", "away"]);
        expect([await after(refused(401)), await after(refused(403))]).toEqual(["unpaired", "otherProject"]);
        expect(await after(REOPENED)).toBeUndefined();
        expect(calls).toEqual(["changed", "changed", "changed", "changed", "returned"]);
    });

    test("opens the project again on a server that does not know it, and stays away while that fails", async () => {
        const known = fixture();
        expect(await known.after(refused(404))).toBeUndefined();
        expect(known.calls).toEqual(["openAgain"]);
        const missing = fixture(() => Promise.reject(new Error("no such folder")));
        expect(await missing.after(refused(404))).toBe("away");
    });

    test("hears nothing more once stopped", async () => {
        const {returning, after, calls} = fixture();
        returning.stop();
        expect(await after(UNREACHABLE)).toBeUndefined();
        expect(calls).toEqual([]);
    });
});
