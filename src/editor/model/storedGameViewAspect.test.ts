import {describe, expect, test} from "../../engine/testing/harness";
import {FREE_ASPECT, GAME_VIEW_ASPECT_STORAGE_KEY} from "./gameViewAspect";
import {MemoryEditorStorage} from "./memoryEditorStorage";
import {centredAspectRectInUnits, StoredGameViewAspect} from "./storedGameViewAspect";

const WIDESCREEN = 16 / 9;
const SQUARE_UNITS = 1;
const TERMINAL_CELL_HEIGHT_PER_WIDTH = 2;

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

describe("centring an aspect in an area of whole, possibly non-square units", () => {
    test("square units fit like pixels", () => {
        expect(centredAspectRectInUnits(1000, 360, WIDESCREEN, SQUARE_UNITS)).toEqual({left: 180, top: 0, width: 640, height: 360});
    });

    test("terminal cells twice as tall as wide take twice the columns per row, so 16:9 in 80 by 24 cells keeps the width and drops rows", () => {
        expect(centredAspectRectInUnits(80, 24, WIDESCREEN, TERMINAL_CELL_HEIGHT_PER_WIDTH)).toEqual({left: 0, top: 1, width: 80, height: 22});
        expect(centredAspectRectInUnits(80, 24, 1, TERMINAL_CELL_HEIGHT_PER_WIDTH)).toEqual({left: 16, top: 0, width: 48, height: 24});
    });

    test("the bars on either side are equal whole units: a frame one unit off centre loses that unit, and a fractional area counts whole units", () => {
        expect(centredAspectRectInUnits(40, 12, 9 / 16, TERMINAL_CELL_HEIGHT_PER_WIDTH)).toEqual({left: 14, top: 1, width: 12, height: 10});
        expect(centredAspectRectInUnits(801.6, 451.2, WIDESCREEN, SQUARE_UNITS)).toEqual({left: 0, top: 1, width: 801, height: 449});
        expect(centredAspectRectInUnits(0, 7, WIDESCREEN, SQUARE_UNITS)).toEqual({left: 0, top: 3.5, width: 0, height: 0});
    });
});
