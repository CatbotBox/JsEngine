import {describe, expect, test} from "../../engine/testing/harness";
import {portFromArguments} from "./gameServer";

const RUNTIME_ARGUMENTS = ["bun", "main.server.ts"];
const DEFAULT_PORT = 7777;
const CHOSEN_PORT = 9000;
const ANY_FREE_PORT = 0;

describe("portFromArguments", () => {
    test("uses the default port unless --port names one, in either form", () => {
        expect(portFromArguments(RUNTIME_ARGUMENTS, DEFAULT_PORT)).toBe(DEFAULT_PORT);
        expect(portFromArguments([...RUNTIME_ARGUMENTS, "--port", `${CHOSEN_PORT}`], DEFAULT_PORT)).toBe(CHOSEN_PORT);
        expect(portFromArguments([...RUNTIME_ARGUMENTS, `--port=${CHOSEN_PORT}`], DEFAULT_PORT)).toBe(CHOSEN_PORT);
        expect(portFromArguments([...RUNTIME_ARGUMENTS, "--port=0"], DEFAULT_PORT)).toBe(ANY_FREE_PORT);
    });

    test("ignores the runtime's own arguments", () => {
        expect(portFromArguments(["--port", "main.server.ts"], DEFAULT_PORT)).toBe(DEFAULT_PORT);
    });

    test("an invalid port throws, naming the value", () => {
        expect(() => portFromArguments([...RUNTIME_ARGUMENTS, "--port=http"], DEFAULT_PORT)).toThrow(`--port expects a port from 0 (any free port) to 65535, got "http"`);
        expect(() => portFromArguments([...RUNTIME_ARGUMENTS, "--port", "70000"], DEFAULT_PORT)).toThrow(`got "70000"`);
        expect(() => portFromArguments([...RUNTIME_ARGUMENTS, "--port"], DEFAULT_PORT)).toThrow("got nothing");
    });
});
