import {describe, expect, test} from "../../engine/testing/harness";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {ADDRESSLESS_CONNECTION_WARNING, AddresslessConnectionWarning} from "./webSocketServerLimits";

const WARNS = true;
const SILENT = false;
const SOME_ADDRESS = "203.0.113.7";

describe("the address-less connection warning", () => {
    test("is said once on a public server that gets a connection with no address, and never for ones that have one", async () => {
        const {warnings} = await capturedConsole(async () => {
            const warning = new AddresslessConnectionWarning(WARNS);
            warning.noteClientKey(undefined);
            warning.noteClientKey(undefined);
            warning.noteClientKey(SOME_ADDRESS);
        });
        expect(warnings.filter(text => text.includes(ADDRESSLESS_CONNECTION_WARNING)).length).toBe(1);
    });

    test("stays silent for a server that is not reachable from outside", async () => {
        const {warnings} = await capturedConsole(async () => new AddresslessConnectionWarning(SILENT).noteClientKey(undefined));
        expect(warnings.length).toBe(0);
    });
});
