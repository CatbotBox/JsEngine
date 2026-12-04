import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import type {EditorComponentDescription, EditorComponentDetails, EditorEntityDetails} from "../editorProtocol";
import {ENGINE_COMPONENT_CATEGORIES} from "../../engine/scene/componentCategories";
import {entityHeaderOf, entityNameOfText, inspectedComponents, isEditableComponent} from "./inspectorSelection";

const MIXED = "~";
const FIELDS_PERSISTENCE = "fields";
const NOT_INFERRED = false;

function component(typeName: string): EditorComponentDetails {
    return {typeName, inspectable: true, inferred: false, fields: {}};
}

function details(entity: number, name: string | null, enabled: boolean, typeNames: readonly string[]): EditorEntityDetails {
    return {entity: entity as Entity, recordId: null, name, enabled, parent: null, siblingIndex: 0, prefabSourcePath: null, components: typeNames.map(component)};
}

function schema(typeName: string, category: string): EditorComponentDescription {
    return {typeName, persistence: FIELDS_PERSISTENCE, fields: [], inferred: NOT_INFERRED, category};
}

describe("inspector selection rules", () => {
    test("one entity heads the inspector with its name, its label as placeholder and its handle", () => {
        expect(entityHeaderOf([details(7, null, true, [])], MIXED)).toEqual({enabled: true, name: "", namePlaceholder: "Entity 7", handle: "#7"});
        expect(entityHeaderOf([details(7, "player", false, [])], MIXED)).toEqual({enabled: false, name: "player", namePlaceholder: "Entity 7", handle: "#7"});
    });

    test("several entities show their shared name and state, or the mixed placeholder and an unknown state", () => {
        expect(entityHeaderOf([details(1, "a", true, []), details(2, "a", true, [])], MIXED)).toEqual({enabled: true, name: "a", namePlaceholder: "", handle: "2 selected"});
        expect(entityHeaderOf([details(1, "a", true, []), details(2, "b", false, [])], MIXED)).toEqual({enabled: undefined, name: "", namePlaceholder: MIXED, handle: "2 selected"});
    });

    test("only components every selected entity has are inspected, and scene-category components never are", () => {
        const schemas = new Map([["Sprite", schema("Sprite", "Rendering")], ["Children", schema("Children", ENGINE_COMPONENT_CATEGORIES.scene)]]);
        const shown = inspectedComponents([details(1, null, true, ["Sprite", "Children", "Tag"]), details(2, null, true, ["Sprite", "Children"])], schemas);
        expect(shown.map(entry => entry.typeName)).toEqual(["Sprite"]);
        expect([isEditableComponent(shown[0], schemas.get("Sprite")), isEditableComponent(shown[0], undefined)]).toEqual([true, false]);
    });

    test("a typed name is trimmed, and an empty one clears the name", () => {
        expect([entityNameOfText("  hero "), entityNameOfText("   ")]).toEqual(["hero", null]);
    });
});
