import {describe, expect, test} from "../testing/harness";
import {Component, ComponentType, Resource} from "../core";
import type {AssetType} from "./assetTypes";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {componentSchema, resourceSchema} from "./componentSchemaBuilder";
import {fieldAlias} from "./fieldSchema";
import type {SceneJsonValue} from "./sceneDocument";
import {registerSchemaEntries} from "./schemaEntries";
import type {SchemaEntry} from "./schemaEntries";

const PERCENT_OPTIONS = {min: 0, max: 1};
const COUNT_OPTIONS = {min: 0};
const PERCENT_FIELD = {key: "chance", kind: "number", typeName: "Percent", options: PERCENT_OPTIONS};

const SOUND_TYPE: AssetType<string> = {name: "sound", valueName: "Sound", fileSuffixes: [".wav"], isAsset: (value): value is string => typeof value === "string", load: path => path, pathOf: path => path};

class Gradient {
    public static readonly fieldType = {
        encode: (gradient: Gradient): SceneJsonValue => [gradient.from, gradient.to],
        decode: (json: SceneJsonValue) => new Gradient((json as number[])[0], (json as number[])[1]),
        defaultValue: () => new Gradient(0, 1),
    };

    public constructor(public readonly from: number, public readonly to: number) {
    }
}

class Patrol extends Component {
    public chance = 0.5;
    public count = 3;
    public gradient = new Gradient(0, 1);
}

class HandWritten extends Component {
    public static readonly schema = componentSchema(HandWritten, "HandWritten").number("chance", {typeName: "Percent"}).build();
    public chance = 0.5;
}

class Jukebox extends Component {
    public song = "intro.wav";
}

class Settings extends Resource {
    public static readonly schema = resourceSchema(Settings, "Settings").number("volume").build();
    public volume = 1;
}

class Score extends Resource {
    public points = 0;
}

function registered(...entries: readonly SchemaEntry[]): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerSchemaEntries(registry, entries);
    return registry;
}

describe("registerSchemaEntries", () => {
    test("registers aliases, field types and asset types before the classes that use them, whatever the list order", () => {
        const registry = registered(
            {kind: "component", ctor: Patrol, name: "Patrol", fields: [
                {key: "chance", kind: "number", typeName: "Percent"},
                {key: "count", kind: "number", typeName: "Count"},
                {key: "gradient", kind: "custom", typeName: "Gradient"},
            ], category: "Combat"},
            {kind: "componentClass", ctor: HandWritten},
            {kind: "componentSchema", build: () => componentSchema(Jukebox, "Jukebox").asset("song", "sound").build()},
            {kind: "resourceClass", ctor: Settings},
            {kind: "resource", ctor: Score, name: "Score", fields: [{key: "points", kind: "integer"}]},
            {kind: "fieldAlias", typeName: "Percent", alias: fieldAlias(PERCENT_OPTIONS)},
            {kind: "fieldAlias", typeName: "Count", alias: fieldAlias(COUNT_OPTIONS, "integer")},
            {kind: "fieldType", typeName: "Gradient", definition: Gradient.fieldType},
            {kind: "assetType", type: SOUND_TYPE as AssetType},
        );
        expect(registry.byName("Patrol")!.fields).toEqual([PERCENT_FIELD, {key: "count", kind: "integer", typeName: "Count", options: COUNT_OPTIONS}, {key: "gradient", kind: "custom", typeName: "Gradient"}]);
        expect(registry.byName("Patrol")!.category).toBe("Combat");
        expect(registry.byType(ComponentType.of(HandWritten))!.fields).toEqual([PERCENT_FIELD]);
        expect(registry.byName("Jukebox")!.fields).toEqual([{key: "song", kind: "asset", assetType: "sound"}]);
        expect([registry.resourceByCtor(Settings)!.fields, registry.resourceByName("Score")!.fields]).toEqual([[{key: "volume", kind: "number"}], [{key: "points", kind: "integer"}]]);
    });

    test("names a field type after its entry and forwards to the codec", () => {
        const gradient = registered({kind: "fieldType", typeName: "Fade", definition: Gradient.fieldType}).customFieldType("Fade")!;
        expect([gradient.name, gradient.encode(new Gradient(2, 7), ""), gradient.decode([2, 7], ""), gradient.defaultValue()]).toEqual(["Fade", [2, 7], new Gradient(2, 7), new Gradient(0, 1)]);
    });

    test("an entry listed twice registers once", () => {
        const entries: readonly SchemaEntry[] = [
            {kind: "componentSchema", build: () => componentSchema(Patrol, "Patrol").number("chance").build()},
            {kind: "resourceSchema", build: () => resourceSchema(Settings, "Settings").number("volume").build()},
            {kind: "assetType", type: SOUND_TYPE as AssetType},
        ];
        const registry = registered(...entries);
        registerSchemaEntries(registry, entries);
        expect([registry.schemas.map(schema => schema.name), registry.resourceSchemas.map(schema => schema.name), registry.assetTypes.map(type => type.name)]).toEqual([["Patrol"], ["Settings"], ["sound", "Settings"]]);
    });
});
