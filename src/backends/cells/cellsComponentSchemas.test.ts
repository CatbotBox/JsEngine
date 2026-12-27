import {describe, expect, test} from "../../engine/testing/harness";
import {engineRegistry} from "../../engine/testing/engineRegistry";
import {savedAndLoaded} from "../../engine/testing/worldRoundTrip";
import {Color} from "../../engine/rendering/color";
import {TextColor} from "../../engine/rendering/textColor";
import {CellAspectRatio} from "./cellAspectRatio";
import {CellRenderSettings} from "./cellRenderSettings";
import {registerCellsComponentSchemas} from "./cellsComponentSchemas";
import {SpriteCellPassSettings} from "./2d/spriteCellPassSettings";
import {MeshCellPassSettings} from "./3d/meshCellPassSettings";

describe("cells component schemas", () => {
    test("the cells settings round-trip at non-default values; workerCount is not saved and CellAspectRatio is implied", () => {
        const registry = engineRegistry();
        registerCellsComponentSchemas(registry);
        const render = Object.assign(new CellRenderSettings(), {backgroundGlyph: ".", backgroundGlyphColor: TextColor.BRIGHT_BLUE, backgroundColor: TextColor.rgb(10, 20, 30)});
        const sprites = Object.assign(new SpriteCellPassSettings(), {maxDepthFade: 12, colorQuantMask: 0xF0F0F0, backgroundColor: Color.hex("#102030"), halfBlockCells: false});
        const meshes = Object.assign(new MeshCellPassSettings(), {
            colorQuantMask: 0xF8F8F8, supersampleX: 4, supersampleY: 1, threadAreaThreshold: Number.POSITIVE_INFINITY, halfBlockCells: false, lodTrianglesPerCell: 8,
        });
        const {saved, loaded} = savedAndLoaded(registry, world => {
            world.entityManager.createEntity("camera", [new CellAspectRatio()]);
            for (const settings of [render, sprites, Object.assign(new MeshCellPassSettings(), meshes, {workerCount: 3})]) world.resources.insert(settings);
        });
        expect(saved.entities[0].components).toEqual({});
        expect(Object.keys(saved.resources!).sort()).toEqual(["CellRenderSettings", "MeshCellPassSettings", "SpriteCellPassSettings"]);
        expect(saved.resources!.CellRenderSettings).toEqual({backgroundGlyph: ".", backgroundGlyphColor: {palette: 12}, backgroundColor: "#0a141e"});
        expect([saved.resources!.MeshCellPassSettings.threadAreaThreshold, saved.resources!.MeshCellPassSettings.workerCount]).toEqual(["Infinity", undefined]);
        const {resources} = loaded;
        expect([{...resources.get(CellRenderSettings)}, {...resources.get(SpriteCellPassSettings)}, {...resources.get(MeshCellPassSettings)}]).toEqual([{...render}, {...sprites}, {...meshes}]);
    });
});
