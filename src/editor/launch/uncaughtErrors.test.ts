import {consoleOverride} from "../../engine/debugging";
import {errorFrames} from "../../engine/debugging/errorStack";
import {originalConsole} from "../../engine/debugging/originalConsole";
import {expect, test} from "../../engine/testing/harness";
import type {EditorConsoleEvent} from "../editorProtocol";
import {ConsoleForwarder} from "../world/consoleForwarding";
import {REPEATED_ERROR_QUIET_MS, reportUncaughtErrors} from "./uncaughtErrors";
import type {UncaughtErrorScope} from "./uncaughtErrors";

const JUST_AFTER_MS = 1;
const EVENT_TYPES = ["error", "unhandledrejection"];
const PROCESS_EVENTS = ["uncaughtException", "unhandledRejection"];

class WorkerScope {
    public prevented = 0;
    public nowMs = 0;
    private readonly listeners = new Map<string, (event: unknown) => void>();
    public readonly process = {on: (event: string, listener: (error: unknown) => void) => void this.listeners.set(event, listener)};

    public addEventListener(type: string, listener: (event: never) => void): void {
        this.listeners.set(type, listener as (event: unknown) => void);
    }

    public throws(type: string, error: unknown): void {
        const event = {error, reason: error, preventDefault: () => this.prevented++};
        this.listeners.get(type)?.(PROCESS_EVENTS.includes(type) ? error : event);
    }
}

function reportedWhile(body: (scope: WorkerScope) => void): EditorConsoleEvent[] {
    const events: EditorConsoleEvent[] = [], forwarder = new ConsoleForwarder(event => events.push(event)), scope = new WorkerScope();
    forwarder.attach();
    consoleOverride.removeConsoleEventListener(originalConsole);
    try {
        reportUncaughtErrors(scope as unknown as UncaughtErrorScope, () => scope.nowMs);
        body(scope);
    } finally {
        consoleOverride.addConsoleEventListener(originalConsole);
        forwarder.detach();
    }
    return events;
}

for (const type of [...EVENT_TYPES, ...PROCESS_EVENTS]) {
    test(`an uncaught error (${type}) goes to the console with the place it came from`, () => {
        const thrown = new TypeError("no such door");
        const [event, ...others] = reportedWhile(scope => {
            scope.throws(type, thrown);
            expect(scope.prevented).toBe(EVENT_TYPES.includes(type) ? 1 : 0);
        });
        expect(others).toEqual([]);
        expect(event.level).toBe("error");
        expect(event.text.endsWith("TypeError: no such door")).toBe(true);
        expect(event.stack).toBe(errorFrames(thrown));
    });
}

test("an error thrown over and over is reported once until it has stopped for a while", () => {
    const events = reportedWhile(scope => {
        const throwAt = (nowMs: number, text: string): void => {
            scope.nowMs = nowMs;
            scope.throws("error", new Error(text));
        };
        throwAt(0, "tick");
        throwAt(REPEATED_ERROR_QUIET_MS - JUST_AFTER_MS, "tick");
        throwAt(REPEATED_ERROR_QUIET_MS + JUST_AFTER_MS, "tick");
        throwAt(REPEATED_ERROR_QUIET_MS + JUST_AFTER_MS, "tock");
        throwAt(REPEATED_ERROR_QUIET_MS + JUST_AFTER_MS + REPEATED_ERROR_QUIET_MS, "tick");
    });
    expect(events.map(event => event.text.split(": ").at(-1))).toEqual(["tick", "tock", "tick"]);
});
