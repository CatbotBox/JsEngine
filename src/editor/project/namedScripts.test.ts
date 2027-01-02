import {describe, expect, test} from "../../engine/testing/harness";
import {namedScriptAddress, scriptAddress, withScriptNames} from "./namedScripts";

const NAME = "https://site.example/__project/p1/worker.js?v=1";

describe("withScriptNames", () => {
    test("a stack names the script instead of holding its whole address", () => {
        const address = namedScriptAddress("play();", NAME);
        expect(withScriptNames(`play@${address}:22:7\nrun@https://site.example/engine.js:1:2\n@${address}:3:1`)).toBe(`play@${NAME}:22:7\nrun@https://site.example/engine.js:1:2\n@${NAME}:3:1`);
    });

    test("other addresses stay as they are", () => {
        const stack = `hold@${scriptAddress("play();")}:1:1`;
        expect(withScriptNames(stack)).toBe(stack);
    });
});
