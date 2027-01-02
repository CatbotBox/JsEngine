import {describe, expect, test} from "../../engine/testing/harness";
import {textWithoutOnlineTilesOrNone} from "./onlineTileMaps";

const AREAS = [{column: 0, row: 0, rows: ["##"]}];

function sceneText(...components: readonly object[]): string {
    return JSON.stringify({format: "jsengine-scene", version: 3, entities: components.map((each, index) => ({id: index + 1, name: "map", enabled: true, components: each}))});
}

describe("scenes with online tile maps", () => {
    test("lose the tiles the server sends, and keep everything else", () => {
        const text = textWithoutOnlineTilesOrNone("cave.scene.json", () => sceneText({TileMap: {areas: AREAS}, NetworkTileMap: {radiusUnits: 9}}, {TileMap: {areas: AREAS}}));
        expect(JSON.parse(text!)).toEqual(JSON.parse(sceneText({TileMap: {areas: []}, NetworkTileMap: {radiusUnits: 9}}, {TileMap: {areas: AREAS}})));
    });

    test("are left as they are when no map is online, and other files aren't read", () => {
        expect(textWithoutOnlineTilesOrNone("cave.scene.json", () => sceneText({TileMap: {areas: AREAS}}))).toBe(undefined);
        expect(textWithoutOnlineTilesOrNone("config.asset.json", () => "not JSON")).toBe(undefined);
    });
});
