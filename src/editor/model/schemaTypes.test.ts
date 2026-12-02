import {describe, expect, test} from "../../engine/testing/harness";
import {SCHEMA_FIELD_KINDS} from "../../engine/scene/dataAssetSchemaTypes";
import type {SceneJsonObject} from "../../engine/scene";
import {choiceOfSpelling, spellingLabel, spellingOfChoice} from "./schemaTypeChoices";
import {schemaTypeProblem, typesEntryNameProblem} from "./schemaTypeProblems";
import type {SchemaTypeContext} from "./schemaTypeProblems";
import {addTypesEntry, removeTypesEntry} from "./schemaTypesEdits";
import {defaultValueOf} from "./schemaValueDefaults";

const TYPES: SceneJsonObject = {Curve: {base: "number"}, Mood: "enum<Calm|Angry=angry>"};
const CONTEXT: SchemaTypeContext = {types: TYPES, assetTypes: new Set(["prefab"]), engineEnumMembers: name => name === "UiGlyphSourceKind" ? ["pixelFont", "host"] : undefined};
const KIND_DEFAULTS: Readonly<Record<string, unknown>> = {
    number: 0, integer: 0, boolean: false, string: "", textLines: [], vec2: [0, 0], vec3: [0, 0, 0], rotation: [0, 0, 0, 1], rgb: "#ffffff", textColor: "default",
};

describe("schema type spellings", () => {
    test("every spelling round-trips through a type choice", () => {
        for (const spelling of ["number", "integer?", "asset<prefab>?", "enum<a|b>", "Curve?", "UiGlyphSourceKind", ["rgb"], ["Curve"], {a: "number"}]) {
            const choice = choiceOfSpelling(spelling)!;
            expect(spellingOfChoice(choice, typeof spelling === "object" && !Array.isArray(spelling) ? spelling : undefined)).toEqual(spelling);
        }
        expect(choiceOfSpelling([["number"]])).toBeUndefined();
        expect([spellingLabel(["Curve"]), spellingLabel({a: "number"}), spellingLabel("asset<prefab>?")]).toEqual(["Curve[]", "struct", "asset<prefab>?"]);
    });

    test("every field kind has the engine's default value, and nullable spellings start as null", () => {
        for (const kind of SCHEMA_FIELD_KINDS) expect([kind, defaultValueOf(kind, CONTEXT)]).toEqual([kind, KIND_DEFAULTS[kind]]);
        expect(["string?", "asset<prefab>", "Curve?"].map(spelling => defaultValueOf(spelling, CONTEXT))).toEqual([null, null, null]);
        expect(["enum<Easy|Hard>", "Mood", "Curve", "UiGlyphSourceKind", ["Curve"]].map(spelling => defaultValueOf(spelling, CONTEXT))).toEqual(["Easy", "Calm", {base: 0}, "pixelFont", []]);
        expect(() => defaultValueOf("Unknown", CONTEXT)).toThrow("Unknown names no entry in types and no engine enum the editor knows");
    });

    test("type problems follow the generator's rules", () => {
        const problem = (spelling: string | string[] | SceneJsonObject) => schemaTypeProblem(choiceOfSpelling(spelling)!, CONTEXT);
        expect(["number?", "asset<prefab>?", "Curve?", "UiGlyphSourceKind", ["enum<a|b>"], {a: "number"}].map(problem)).toEqual([undefined, undefined, undefined, undefined, undefined, undefined]);
        expect(problem("boolean?")).toBe("A boolean cannot be nullable");
        expect(problem("Mood?")).toBe("An enum cannot be nullable");
        expect(problem("UiGlyphSourceKind?")).toBe("An enum cannot be nullable");
        expect(problem("asset<sound>")).toBe("\"sound\" is not a registered asset type");
        expect(problem("enum<a|a>")).toBe("enum member \"a\" repeats a name or value");
        expect(problem("Missing")).toBe("Missing names no entry in types and no engine enum the editor knows");
        expect(schemaTypeProblem({base: {kind: "field", fieldKind: "number"}, nullable: true, list: true}, CONTEXT)).toBe("A list cannot be nullable");
        expect(schemaTypeProblem({base: {kind: "struct"}, nullable: true, list: false}, CONTEXT)).toBe("An inline struct cannot be nullable; declare it in types to make it nullable");
    });
});

describe("types entries", () => {
    const document = {type: "GameConfig", types: TYPES, schema: {curve: "Curve", curves: [{c: "Curve?"}]}, fields: {curve: {base: 1}, curves: []}};

    test("a new entry needs a fresh identifier that is no field kind and not the asset's own type", () => {
        expect(addTypesEntry("Spawn", {share: "Curve"})(document).document.types).toEqual({...TYPES, Spawn: {share: "Curve"}});
        expect(["Curve", "number", "GameConfig", "9lives"].map(name => typesEntryNameProblem(name, TYPES, "GameConfig"))).toEqual([
            "Curve is already in types", "number is a field kind", "GameConfig is this asset's own type", "\"9lives\" is not a type name",
        ]);
        expect(() => addTypesEntry("Curve", {a: "number"})(document)).toThrow("Curve is already in types");
    });

    test("an entry still in use is kept and its users are named; an unused one goes", () => {
        expect(() => removeTypesEntry("Curve")(document)).toThrow("Curve is still used by schema.curve, schema.curves.c");
        expect(removeTypesEntry("Mood")(document).document.types).toEqual({Curve: {base: "number"}});
    });
});
