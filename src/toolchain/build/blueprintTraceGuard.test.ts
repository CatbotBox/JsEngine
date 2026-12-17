import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {SOURCE_ROOT} from "../repoPaths";
import {blueprintTraceInGameBundle} from "./blueprintTraceGuard";

const BUNDLE = "2d/main.web-pixels.worker.js";
const GAME_MODULE = join(SOURCE_ROOT, "engine", "core", "world.ts");
const TRACE_MODULE = join(SOURCE_ROOT, "engine", "blueprints", "blueprintTraceCalls.ts");
const DOCUMENT_MODULE = join(SOURCE_ROOT, "engine", "blueprints", "blueprintDocument.ts");

describe("blueprintTraceInGameBundle", () => {
    test("a game bundle without the trace runtime or an unfolded trace constant passes", () => {
        expect(blueprintTraceInGameBundle({name: BUNDLE, modules: [GAME_MODULE, DOCUMENT_MODULE], text: "var world = 1;"})).toEqual([]);
    });

    test("a game bundle holding the trace runtime or still reading the trace constant fails", () => {
        const problems = blueprintTraceInGameBundle({name: BUNDLE, modules: [GAME_MODULE, TRACE_MODULE], text: "if (globalThis.JSENGINE_BLUEPRINT_TRACE) trace();"});
        expect(problems).toEqual([
            `${BUNDLE}: a game bundle contains src/engine/blueprints/blueprintTraceCalls.ts, the blueprint trace runtime only editor worlds carry`,
            `${BUNDLE}: a game bundle still reads JSENGINE_BLUEPRINT_TRACE, which game builds define as false`,
        ]);
    });
});
