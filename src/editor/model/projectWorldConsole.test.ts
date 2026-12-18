import {describe, expect, test} from "../../engine/testing/harness";
import {consoleTimeText} from "./consoleLog";
import {ProjectWorldConsole} from "./projectWorldConsole";

const NOW_MS = 1_700_000_000_000;
const LOGGED_MS = 1_700_000_000_500;
const CAPACITY = 2;
const GRAPH_SOURCE = {graph: "Mover", path: "blueprints/mover.blueprint.json", nodeId: null};

describe("ProjectWorldConsole (the project world's console output and the session's notices in one log)", () => {
    test("notices become entries at their level, stamped now; the world's console events keep their own time, stack and blueprint source", () => {
        const projectConsole = new ProjectWorldConsole(() => NOW_MS);
        projectConsole.notice("info", "Starting Demo...");
        projectConsole.notice("warn", "slow");
        projectConsole.receive({kind: "console", level: "log", text: "hello from the game", timeMs: LOGGED_MS});
        projectConsole.receive({kind: "console", level: "error", text: "bad", timeMs: LOGGED_MS, stack: "at game.ts:3", blueprint: GRAPH_SOURCE});
        expect(projectConsole.log.entries.map(entry => [entry.level, entry.text, entry.timeMs, entry.stack, entry.blueprint])).toEqual([
            ["info", "Starting Demo...", NOW_MS, undefined, undefined],
            ["warn", "slow", NOW_MS, undefined, undefined],
            ["log", "hello from the game", LOGGED_MS, undefined, undefined],
            ["error", "bad", LOGGED_MS, "at game.ts:3", GRAPH_SOURCE],
        ]);
    });

    test("a stopped world is an error entry like the DOM editor's, and other events add nothing", () => {
        const projectConsole = new ProjectWorldConsole(() => NOW_MS);
        projectConsole.receive({kind: "worldStopped", error: "boom", stack: "at system.ts:9"});
        projectConsole.receive({kind: "modeChanged", mode: "play", gameplayTicks: 0});
        projectConsole.receive({kind: "gameCameraChanged", present: false});
        expect(projectConsole.log.entries.map(entry => [entry.level, entry.text, entry.stack])).toEqual([["error", "World stopped: boom", "at system.ts:9"]]);
    });

    test("the log keeps only the newest entries", () => {
        const projectConsole = new ProjectWorldConsole(() => NOW_MS, CAPACITY);
        for (const text of ["a", "b", "c"]) projectConsole.notice("info", text);
        expect(projectConsole.log.entries.map(entry => entry.text)).toEqual(["b", "c"]);
    });

    test("console rows show the local time to the millisecond", () => {
        expect(consoleTimeText(new Date(2026, 0, 2, 3, 4, 5, 6).getTime())).toBe("03:04:05.006");
    });
});
