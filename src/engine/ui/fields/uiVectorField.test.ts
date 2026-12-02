import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {ComponentSchemaRegistry} from "../../scene/componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION} from "../../scene/dataAssetDocument";
import {dataAssetsOf} from "../../scene/dataAssets";
import {registerEngineComponentSchemas} from "../../scene/engineComponentSchemas";
import {registerSchemaEntries} from "../../scene/schemaEntries";
import {serializeWorld} from "../../scene/sceneSerialization";
import {deserializeInto} from "../../scene/sceneDeserialization";
import {UI_VECTOR_FIELD_THEME_SCHEMA_ENTRY} from "../schemas";
import {DEFAULT_VECTOR_AXIS_LABELS, MAX_VECTOR_AXES, MIN_VECTOR_AXES, UiVectorField} from "./uiVectorField";
import {setVectorAxisValue, vectorAxisCount, vectorAxisLabel, vectorAxisValue, vectorValues} from "./uiVectorFieldAxes";
import {builtInUiVectorFieldTheme, UI_VECTOR_FIELD_THEME_RESOURCE_NAME, UiVectorFieldTheme, vectorLabelColor} from "./uiVectorFieldTheme";

const THEME_PATH = "assets/uiVectorFieldTheme.asset.json";
const THEMED_PALETTE = 13;
const ROTATION_UNIT = "°";

function vector(fields: Partial<UiVectorField>): UiVectorField {
    return Object.assign(new UiVectorField(), fields);
}

describe("UiVectorField", () => {
    test("is an unbounded three-axis vector labelled X, Y, Z by default", () => {
        const field = new UiVectorField();
        expect([field.axes, field.min, field.max, field.unit]).toEqual([3, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, ""]);
        expect([0, 1, 2, 3].map(axis => vectorAxisLabel(field, axis))).toEqual([...DEFAULT_VECTOR_AXIS_LABELS]);
    });

    test("axes clamp to two through four, values read and write by axis index, and labels fall back per axis", () => {
        expect([1, 2, 3.4, 4, 9, Number.NaN].map(axes => vectorAxisCount({axes}))).toEqual([MIN_VECTOR_AXES, 2, 3, 4, MAX_VECTOR_AXES, MIN_VECTOR_AXES]);
        const field = vector({axes: 4, x: 1, y: 2, z: 3, w: 4, labels: ["R", "G"]});
        setVectorAxisValue(field, 2, 7);
        expect([vectorValues(field), vectorAxisValue(field, 3)]).toEqual([[1, 2, 7, 4], 4]);
        expect([0, 1, 2, 3].map(axis => vectorAxisLabel(field, axis))).toEqual(["R", "G", "Z", "W"]);
    });

    test("saves its values, infinite limits, labels and unit in a scene and loads them back", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const saved = new World({platform: new MemoryPlatform()});
        saved.entityManager.createEntity("rotation", [vector({x: 10, y: -20, z: 30, labels: ["P", "Y", "R"], unit: ROTATION_UNIT, decimals: 1})]);
        const {document} = serializeWorld(saved, registry);
        const fields = document.entities.find(entity => entity.name === "rotation")!.components.UiVectorField as Record<string, unknown>;
        expect([fields.min, fields.max, fields.labels, fields.unit]).toEqual(["-Infinity", "Infinity", ["P", "Y", "R"], ROTATION_UNIT]);
        const loaded = new World({platform: new MemoryPlatform()});
        const {entities} = deserializeInto(loaded, registry, JSON.parse(JSON.stringify(document)));
        const field = loaded.entityManager.getComponent<UiVectorField>(entities[0], UiVectorField)!;
        expect([field.x, field.y, field.z, field.min, field.max, field.decimals, field.unit]).toEqual([10, -20, 30, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, 1, ROTATION_UNIT]);
    });

    test("the built-in theme colours each axis letter differently, and a data asset sets only the theme fields it names", () => {
        const theme = builtInUiVectorFieldTheme();
        expect(new Set([0, 1, 2, 3].map(axis => vectorLabelColor(theme, axis))).size).toBe(4);
        const fields = {xLabelColor: {palette: THEMED_PALETTE}, axisGap: 2};
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: UI_VECTOR_FIELD_THEME_RESOURCE_NAME, fields});
        const world = new World({platform: new MemoryPlatform({files: {[THEME_PATH]: text}})});
        const registry = new ComponentSchemaRegistry();
        registerSchemaEntries(registry, [UI_VECTOR_FIELD_THEME_SCHEMA_ENTRY]);
        const loaded = dataAssetsOf(world, registry).load(THEME_PATH, UiVectorFieldTheme);
        expect([loaded.xLabelColor, loaded.axisGap, loaded.yLabelColor, loaded.labelGap]).toEqual([TextColor.palette(THEMED_PALETTE), 2, theme.yLabelColor, theme.labelGap]);
    });
});
