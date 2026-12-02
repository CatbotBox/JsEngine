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
        expect(desktopSaveDataRouteOf("/__save/../escape")).toBeUndefined();
        expect(desktopSaveDataRouteOf("/__save/Swarm/../x")).toBeUndefined();
        expect(desktopSaveDataRouteOf("/__save/Swarm/a%2Fb")).toBeUndefined();
        expect(desktopSaveDataRouteOf("/__save/a%3Ab/key")).toBeUndefined();
        expect(desktopSaveDataRouteOf("/__save/%E0%A4%A/key")).toBeUndefined();
        expect(desktopSaveDataRouteOf("/__save/Swarm")).toBeUndefined();
        expect(desktopSaveDataRouteOf("/other/Swarm/key")).toBeUndefined();
    });

    test("game names become folder names that are safe on every desktop", () => {
        expect(saveFolderNameOf("Swarm")).toBe("Swarm");
        expect(saveFolderNameOf("Swarm: Reloaded?")).toBe("Swarm- Reloaded-");
        expect(saveFolderNameOf("  ...  ")).toBe("game");
        expect(saveFolderNameOf("..")).toBe("game");
    });

    test("a listing needs its directory and text documents under valid keys", () => {
        expect(isDesktopSaveDataListing({directory: "C:/saves", documents: {unlocks: "[]"}})).toBe(true);
        expect(isDesktopSaveDataListing({directory: "C:/saves", documents: {unlocks: 1}})).toBe(false);
        expect(isDesktopSaveDataListing({directory: "C:/saves", documents: {"../x": "[]"}})).toBe(false);
        expect(isDesktopSaveDataListing({documents: {}})).toBe(false);
        expect(isDesktopSaveDataListing(null)).toBe(false);
    });
});
