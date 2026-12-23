import {describe, expect, test} from "../../engine/testing/harness";
import {typeDiagnosticsStatusText} from "./typeDiagnostics";

const REMOVED_KEY = "scripts/rules.ts:4:19 Property 'lives' does not exist on type 'GameConfig'.";
const WRONG_TYPE = "scripts/hud.ts:2:7 Type 'string' is not assignable to type 'number'.";

describe("type diagnostics in the editor", () => {
    test("the status counts the errors and names the first", () => {
        expect(typeDiagnosticsStatusText([REMOVED_KEY, WRONG_TYPE])).toBe(`The game code has type errors (2, the game still runs): ${REMOVED_KEY}`);
    });
});
