import {describe, expect, test} from "../testing/harness";
import {desktopSaveDataRouteOf, desktopSaveDataUrl, isDesktopSaveDataListing} from "./desktopSaveDataRoutes";
import {saveFolderNameOf} from "./saveFolderName";

describe("desktop save data routes", () => {
    test("URLs round-trip to the game folder and key they name", () => {
        expect(desktopSaveDataUrl("Swarm")).toBe("/__save/Swarm/");
        expect(desktopSaveDataRouteOf(desktopSaveDataUrl("Swarm"))).toEqual({gameFolder: "Swarm", key: undefined});
        expect(desktopSaveDataRouteOf(desktopSaveDataUrl("Space Game", "highScores"))).toEqual({gameFolder: "Space Game", key: "highScores"});
    });

    test("paths that would leave the save folder or name no valid key are refused", () => {
        for (const path of ["/__save/../escape", "/__save/Swarm/../x", "/__save/Swarm/a%2Fb", "/__save/a%3Ab/key", "/__save/%E0%A4%A/key", "/__save/Swarm", "/other/Swarm/key"]) expect(desktopSaveDataRouteOf(path)).toBeUndefined();
    });

    test("game names become folder names that are safe on every desktop", () => {
        expect(["Swarm", "Swarm: Reloaded?", "  ...  ", ".."].map(saveFolderNameOf)).toEqual(["Swarm", "Swarm- Reloaded-", "game", "game"]);
    });

    test("a listing needs its directory and text documents under valid keys", () => {
        expect(isDesktopSaveDataListing({directory: "C:/saves", documents: {unlocks: "[]"}})).toBe(true);
        expect(isDesktopSaveDataListing({directory: "C:/saves", documents: {unlocks: 1}})).toBe(false);
        expect(isDesktopSaveDataListing({directory: "C:/saves", documents: {"../x": "[]"}})).toBe(false);
        expect(isDesktopSaveDataListing({documents: {}})).toBe(false);
        expect(isDesktopSaveDataListing(null)).toBe(false);
    });
});
