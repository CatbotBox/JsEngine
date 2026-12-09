import {describe, expect, test} from "@jsengine/engine/testing";
import {UNLIMITED_LENGTH} from "@jsengine/engine/ui";
import {NEXT_CHOICE, NO_RECENT_ADDRESS, PREVIOUS_CHOICE, steppedRecentIndex, withCharacterAdded, withLastCharacterRemoved, withLastCharacterStepped} from "./addressPicker";

const CHARACTERS = "0123456789.:";
const MAX_LENGTH = 6;
const THREE_RECENT = 3;
const NO_RECENT = 0;

describe("address picker", () => {
    test("stepping changes the last character through the list, wrapping both ways, and starts an empty address", () => {
        expect(withLastCharacterStepped("", CHARACTERS, NEXT_CHOICE)).toBe("0");
        expect(withLastCharacterStepped("", CHARACTERS, PREVIOUS_CHOICE)).toBe(":");
        expect(withLastCharacterStepped("19", CHARACTERS, NEXT_CHOICE)).toBe("1.");
        expect(withLastCharacterStepped("1:", CHARACTERS, NEXT_CHOICE)).toBe("10");
        expect(withLastCharacterStepped("10", CHARACTERS, PREVIOUS_CHOICE)).toBe("1:");
        expect(withLastCharacterStepped("1x", CHARACTERS, NEXT_CHOICE)).toBe("10");
    });

    test("adding appends the first character up to the length cap, and removing drops the last", () => {
        expect(withCharacterAdded("19", CHARACTERS, MAX_LENGTH)).toBe("190");
        expect(withCharacterAdded("123456", CHARACTERS, MAX_LENGTH)).toBe("123456");
        expect(withCharacterAdded("1234567", CHARACTERS, UNLIMITED_LENGTH)).toBe("12345670");
        expect(withLastCharacterRemoved("192")).toBe("19");
        expect(withLastCharacterRemoved("")).toBe("");
    });

    test("recent addresses cycle both ways from none", () => {
        expect(steppedRecentIndex(NO_RECENT_ADDRESS, THREE_RECENT, NEXT_CHOICE)).toBe(0);
        expect(steppedRecentIndex(NO_RECENT_ADDRESS, THREE_RECENT, PREVIOUS_CHOICE)).toBe(2);
        expect(steppedRecentIndex(2, THREE_RECENT, NEXT_CHOICE)).toBe(0);
        expect(steppedRecentIndex(0, THREE_RECENT, PREVIOUS_CHOICE)).toBe(2);
        expect(steppedRecentIndex(NO_RECENT_ADDRESS, NO_RECENT, NEXT_CHOICE)).toBe(NO_RECENT_ADDRESS);
    });
});
