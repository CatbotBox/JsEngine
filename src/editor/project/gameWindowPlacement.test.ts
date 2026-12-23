import {describe, expect, test} from "../../engine/testing/harness";
import {clampedScreenBounds, defaultWindowedBounds, isFullscreenShortcut, placementOfText, placementText} from "./gameWindowPlacement";
import type {FullscreenShortcutInput, GameWindowPlacement} from "./gameWindowPlacement";

const FULL_HD_WORK_AREA = {x: 0, y: 0, width: 1920, height: 1040};
const SECOND_MONITOR_WORK_AREA = {x: 1920, y: 0, width: 2560, height: 1400};
const PLAIN_KEY = {type: "keyDown", alt: false, control: false, meta: false};

function key(input: Partial<FullscreenShortcutInput> & {readonly key: string}): FullscreenShortcutInput {
    return {...PLAIN_KEY, ...input};
}

describe("game window placement", () => {
    test("F11 and Alt+Enter toggle fullscreen; plain Enter, Ctrl+F11, Alt+F11 and key releases do not", () => {
        expect(isFullscreenShortcut(key({key: "F11"}))).toBe(true);
        expect(isFullscreenShortcut(key({key: "Enter", alt: true}))).toBe(true);
        expect(isFullscreenShortcut(key({key: "Enter"}))).toBe(false);
        expect(isFullscreenShortcut(key({key: "F11", control: true}))).toBe(false);
        expect(isFullscreenShortcut(key({key: "F11", alt: true}))).toBe(false);
        expect(isFullscreenShortcut(key({key: "F11", type: "keyUp"}))).toBe(false);
    });

    test("the first windowed size is 16:9 at most 80% of the work area, centred on it", () => {
        expect(defaultWindowedBounds(FULL_HD_WORK_AREA)).toEqual({x: 224, y: 106, width: 1472, height: 828});
        const bounds = defaultWindowedBounds(SECOND_MONITOR_WORK_AREA);
        expect(bounds.width * 9).toBe(bounds.height * 16);
        expect(bounds.x).toBeGreaterThan(SECOND_MONITOR_WORK_AREA.x);
    });

    test("clamping keeps a window inside the screen area and shrinks one larger than it", () => {
        expect(clampedScreenBounds({x: 100, y: 100, width: 400, height: 300}, FULL_HD_WORK_AREA)).toEqual({x: 100, y: 100, width: 400, height: 300});
        expect(clampedScreenBounds({x: -300, y: 2000, width: 400, height: 300}, FULL_HD_WORK_AREA)).toEqual({x: 0, y: 740, width: 400, height: 300});
        expect(clampedScreenBounds({x: 1800, y: -50, width: 400, height: 300}, FULL_HD_WORK_AREA)).toEqual({x: 1520, y: 0, width: 400, height: 300});
        expect(clampedScreenBounds({x: 50, y: 50, width: 4000, height: 3000}, SECOND_MONITOR_WORK_AREA)).toEqual({x: 1920, y: 0, width: 2560, height: 1400});
    });

    test("a placement round-trips through its file, and a broken or partial file is ignored", () => {
        const placement: GameWindowPlacement = {fullscreen: false, maximized: true, bounds: {x: -8, y: 12, width: 1280, height: 720}};
        expect(placementOfText(placementText(placement))).toEqual(placement);
        expect(placementOfText(undefined)).toBeUndefined();
        expect(placementOfText("{")).toBeUndefined();
        expect(placementOfText(JSON.stringify({fullscreen: true, maximized: false, bounds: {x: 0, y: 0, width: 0, height: 720}}))).toBeUndefined();
        expect(placementOfText(JSON.stringify({fullscreen: true, bounds: placement.bounds}))).toBeUndefined();
    });
});
