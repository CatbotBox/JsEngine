import {describe, expect, test} from "@jsengine/engine/testing";
import {readSetting, readTextSetting, writeSetting, writeTextSetting} from "./settingPath";

const ROOT_NAME = "Tuning";

function tuning() {
    return {seed: undefined as number | undefined, ship: {lives: 3, name: "ship"}, waves: {jitter: 0.25}};
}

describe("setting paths", () => {
    test("read and write follow a dotted path, an unset value reading as undefined", () => {
        const root = tuning();
        expect(readSetting(root, "ship.lives", ROOT_NAME)).toBe(3);
        expect(readSetting(root, "seed", ROOT_NAME)).toBeUndefined();
        writeSetting(root, "ship.lives", ROOT_NAME, 5);
        writeSetting(root, "seed", ROOT_NAME, 7);
        expect(root.ship.lives).toBe(5);
        expect(root.seed).toBe(7);
        writeSetting(root, "seed", ROOT_NAME, undefined);
        expect(root.seed).toBeUndefined();
    });

    test("a path to a missing or non-number field throws naming the path and the root", () => {
        const root = tuning();
        expect(() => readSetting(root, "ship.livs", ROOT_NAME)).toThrow(`"ship.livs" names no number field of ${ROOT_NAME}`);
        expect(() => readSetting(root, "hull.lives", ROOT_NAME)).toThrow(`"hull.lives" names no number field of ${ROOT_NAME}`);
        expect(() => readSetting(root, "ship.name", ROOT_NAME)).toThrow(`"ship.name" names no number field of ${ROOT_NAME}`);
        expect(() => writeSetting(root, "ship", ROOT_NAME, 1)).toThrow(`"ship" names no number field of ${ROOT_NAME}`);
    });

    test("text settings read and write string fields, and a path to a non-text field throws", () => {
        const root = tuning();
        expect(readTextSetting(root, "ship.name", ROOT_NAME)).toBe("ship");
        writeTextSetting(root, "ship.name", ROOT_NAME, "ace");
        expect(root.ship.name).toBe("ace");
        expect(() => readTextSetting(root, "ship.lives", ROOT_NAME)).toThrow(`"ship.lives" names no text field of ${ROOT_NAME}`);
        expect(() => writeTextSetting(root, "seed", ROOT_NAME, "x")).toThrow(`"seed" names no text field of ${ROOT_NAME}`);
    });
});
