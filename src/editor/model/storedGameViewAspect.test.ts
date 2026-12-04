import {describe, expect, test} from "../../engine/testing/harness";
import {FREE_ASPECT, GAME_VIEW_ASPECT_STORAGE_KEY} from "./gameViewAspect";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {evenlyCentredInWholeUnits, fittedAspectRectInUnits, StoredGameViewAspect} from "./storedGameViewAspect";

const WIDESCREEN = 16 / 9;
const SQUARE_UNITS = 1;

describe("StoredGameViewAspect (the Game view aspect kept in editor storage)", () => {
    test("starts free, remembers a choice in storage and reads it back in a new editor; an unknown id is free", () => {
        const storage = new MemoryEditorStorage();
        const aspect = new StoredGameViewAspect(() => storage);
        expect(aspect.gameViewAspect()).toBe(FREE_ASPECT.id);
        aspect.setGameViewAspect("4:3");
        expect([aspect.gameViewAspect(), storage.read(GAME_VIEW_ASPECT_STORAGE_KEY)]).toEqual(["4:3", "4:3"]);
        expect(new StoredGameViewAspect(() => storage).chosen.widthToHeight).toBe(4 / 3);
        aspect.setGameViewAspect("21:9");
        expect(aspect.chosen).toBe(FREE_ASPECT);
    });

    test("follows the storage it is given when that changes, like the app's storage arriving with its world", () => {
        const early = new MemoryEditorStorage(), late = new MemoryEditorStorage();
        late.write(GAME_VIEW_ASPECT_STORAGE_KEY, "1:1");
        let storage = early;
        const aspect = new StoredGameViewAspect(() => storage);
        expect(aspect.gameViewAspect()).toBe(FREE_ASPECT.id);
        storage = late;
        expect(aspect.gameViewAspect()).toBe("1:1");
    });
});

describe("fitting an aspect into an area of possibly non-square units", () => {
    test("square units fit like pixels", () => {
        expect(fittedAspectRectInUnits(1000, 360, WIDESCREEN, SQUARE_UNITS)).toEqual({left: 180, top: 0, width: 640, height: 360});
    });

    test("screen units twice as tall as wide take twice the columns per row, so 16:9 in 80 by 24 units keeps the width and drops rows", () => {
        expect(fittedAspectRectInUnits(80, 24, WIDESCREEN, SCREEN_UNIT_HEIGHT_PER_WIDTH)).toEqual({left: 0, top: 1, width: 80, height: 22});
        expect(fittedAspectRectInUnits(80, 24, 1, SCREEN_UNIT_HEIGHT_PER_WIDTH)).toEqual({left: 16, top: 0, width: 48, height: 24});
    });

    test("on a whole-unit grid the bars on either side are equal: a frame one unit off centre loses that unit, and a fractional area counts whole units", () => {
        const portrait = fittedAspectRectInUnits(40, 12, 9 / 16, SCREEN_UNIT_HEIGHT_PER_WIDTH);
        expect(evenlyCentredInWholeUnits(40, 12, portrait)).toEqual({left: 14, top: 1, width: 12, height: 10});
        expect(evenlyCentredInWholeUnits(801.6, 451.2, {left: 0, top: 0, width: 801, height: 450})).toEqual({left: 0, top: 1, width: 801, height: 449});
        expect(evenlyCentredInWholeUnits(0, 7, {left: 0, top: 0, width: 0, height: 0})).toEqual({left: 0, top: 3.5, width: 0, height: 0});
    });
});
