import {describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {World} from "../../core";
import {ComponentSchemaRegistry} from "../../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../../scene/engineComponentSchemas";
import {serializeWorld} from "../../scene/sceneSerialization";
import {deserializeInto} from "../../scene/sceneDeserialization";
import {MAX_VECTOR_AXES, MIN_VECTOR_AXES, UiVectorField} from "./uiVectorField";
import {setVectorAxisValue, vectorAxisCount, vectorAxisLabel, vectorAxisValue, vectorValues} from "./uiVectorFieldAxes";

const ROTATION_UNIT = "°";

function vector(fields: Partial<UiVectorField>): UiVectorField {
    return Object.assign(new UiVectorField(), fields);
}

describe("UiVectorField", () => {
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
});
