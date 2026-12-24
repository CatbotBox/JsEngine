import {describe, expect, test} from "../testing/harness";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {Component, ComponentType, Resource} from "../core";
import type {Entity} from "../core";
import {NULL_ENTITY} from "../core/entity";
import {Vec2, Vec3} from "../math/types/vec";
import type {Mesh} from "../rendering/3d/mesh";
import {MESH_ASSET_TYPE} from "../rendering/3d/meshAssetType";
import type {AssetType} from "./assetTypes";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {componentSchema, resourceSchema, structFields} from "./componentSchemaBuilder";
import {DATA_ASSET_FILE_SUFFIX} from "./dataAssetDocument";
import type {ComponentSchema, FieldSchema, FieldTypeDefinition} from "./fieldSchema";
import type {PrefabAsset} from "./prefabAsset";

const PERCENT_OPTIONS = {min: 0, max: 1, slider: true};

class Curve {
    public keys: number[] = [];
}

const CURVE_TYPE: FieldTypeDefinition<Curve> = {
    name: "Curve",
    encode: curve => curve.keys,
    decode: json => Object.assign(new Curve(), {keys: json as number[]}),
    defaultValue: () => new Curve(),
};

class Range {
    public min = 0;
    public max = 1;
}

const RANGE_FIELDS = structFields<Range>().number("min").number("max").build();

class Tuning extends Resource {
    public speed = 2;
}

class Mover extends Component {
    public speed = 1;
    public chance = 0.5;
    public count = 3;
    public label = "";
    public path: Vec2 = Vec2.alloc();
    public readonly position = Vec3.alloc();
    public falloff = new Curve();
    public spread = new Range();
    public maybeSpread: Range | undefined = undefined;
    public ranges: Range[] = [];
    public targets: Entity[] = [];
    public limit: number | undefined = undefined;
    public tuning: Tuning | undefined = undefined;
    public spawn: PrefabAsset | undefined = undefined;
    public model: Mesh | undefined = undefined;
}

class HandWritten extends Component {
    public static readonly schema = componentSchema(HandWritten, "HandWritten").number("speed").build();
    public speed = 1;
    public secret = 0;
}

class Plain extends Component {
    public speed = 4;
}

class Leftover extends Resource {
    public level = 1;
}

function moverSchema(...fields: readonly FieldSchema[]): ComponentSchema<Mover> {
    return {name: "Mover", ctor: Mover, persistence: "fields", fields, create: () => new Mover()};
}

describe("componentSchema builder", () => {
    test("emits every field kind with its options, and the schema registers as it is", () => {
        const create = () => new Range();
        const schema = componentSchema(Mover, "Mover")
            .number("speed", {min: 0, unit: "m/s"})
            .string("label", {typeName: "Label"})
            .vec2("path")
            .struct("spread", RANGE_FIELDS, {typeName: "Range", create})
            .nullableStruct("maybeSpread", RANGE_FIELDS, {typeName: "Range", create})
            .list("targets", {kind: "entity", nullable: true})
            .nullableNumber("limit", {uncapped: true})
            .dataAsset("tuning", Tuning, "Tuning")
            .prefab("spawn")
            .mesh("model")
            .build();
        expect(schema.fields).toEqual([
            {key: "speed", kind: "number", options: {min: 0, unit: "m/s"}},
            {key: "label", kind: "string", nullable: false, typeName: "Label"},
            {key: "path", kind: "vec2"},
            {key: "spread", kind: "struct", typeName: "Range", fields: RANGE_FIELDS, create},
            {key: "maybeSpread", kind: "struct", nullable: true, typeName: "Range", fields: RANGE_FIELDS, create},
            {key: "targets", kind: "list", element: {kind: "entity", nullable: true}},
            {key: "limit", kind: "number", nullable: true, uncapped: true},
            {key: "tuning", kind: "asset", assetType: "Tuning"},
            {key: "spawn", kind: "asset", assetType: "prefab"},
            {key: "model", kind: "asset", assetType: "mesh"},
        ]);
        const registry = new ComponentSchemaRegistry();
        registry.registerResource(resourceSchema(Tuning, "Tuning").number("speed").build());
        registry.register(schema);
        expect(registry.byName("Mover")).toBe(schema);
    });

    test("replicated() marks the field declared just before it, and the mark survives alias resolution", () => {
        const schema = componentSchema(Mover, "Mover").number("speed").replicated().integer("count").vec3("position").replicated({interpolate: true})
            .number("chance", {typeName: "Percent"}).replicated({quantizeStep: 0.25}).build();
        const registry = new ComponentSchemaRegistry();
        registry.registerFieldAlias("Percent", {options: PERCENT_OPTIONS});
        registry.register(schema);
        for (const {fields} of [schema, registry.byName("Mover")!]) expect(fields.map(field => field.replicated)).toEqual([{}, undefined, {interpolate: true}, {quantizeStep: 0.25}]);
        expect(() => componentSchema(Mover, "Mover").replicated()).toThrow("Mover: replicated() needs a field before it");
    });
});

describe("ComponentSchemaRegistry field types", () => {
    test("aliases merge their options into fields with that type name; explicit options win and the kind can change", () => {
        const registry = new ComponentSchemaRegistry();
        registry.registerFieldAlias("Percent", {options: PERCENT_OPTIONS});
        registry.registerFieldAlias("Count", {kind: "integer", options: {min: 0}});
        registry.registerFieldType(CURVE_TYPE);
        registry.register(moverSchema(
            {key: "chance", kind: "number", typeName: "Percent", options: {max: 2}},
            {key: "count", kind: "number", typeName: "Count"},
            {key: "falloff", kind: "struct", typeName: "Curve", fields: []},
            {key: "ranges", kind: "list", element: {kind: "list", element: {kind: "number", typeName: "Percent"}}},
        ));
        expect(registry.byName("Mover")!.fields).toEqual([
            {key: "chance", kind: "number", typeName: "Percent", options: {min: 0, max: 2, slider: true}},
            {key: "count", kind: "integer", typeName: "Count", options: {min: 0}},
            {key: "falloff", kind: "custom", typeName: "Curve"},
            {key: "ranges", kind: "list", element: {kind: "list", element: {kind: "number", typeName: "Percent", options: PERCENT_OPTIONS}}},
        ]);
    });

    const refused: readonly {readonly what: string, readonly field: FieldSchema, readonly message: string}[] = [
        {what: "a fractional default under an integer alias", field: {key: "chance", kind: "number", typeName: "Whole"}, message: `field "chance" does not fit kind "integer"`},
        {what: "an unregistered custom type", field: {key: "falloff", kind: "custom", typeName: "Curve"}, message: `Component schema "Mover": field "falloff" uses the custom field type "Curve", which is not registered`},
        {what: "an unregistered custom type in a list", field: {key: "ranges", kind: "list", element: {kind: "custom", typeName: "Curve"}}, message: `field "ranges[]" uses the custom field type "Curve"`},
        {what: "a struct member listed twice", field: {key: "spread", kind: "struct", fields: [{key: "min", kind: "number"}, {key: "min", kind: "number"}]}, message: `field "spread.min" is listed twice`},
        {what: "an empty asset type", field: {key: "model", kind: "asset", assetType: ""}, message: `asset field "model" needs a non-empty assetType`},
    ];
    for (const {what, field, message} of refused) {
        test(`refuses ${what}, naming the field`, () => {
            const registry = new ComponentSchemaRegistry();
            registry.registerFieldAlias("Whole", {kind: "integer", options: {}});
            expect(() => registry.register(moverSchema(field))).toThrow(message);
            expect(registry.byName("Mover")).toBeUndefined();
        });
    }

    test("a created list whose element does not fit its kind is refused naming the element", () => {
        const schema = moverSchema({key: "targets", kind: "list", element: {kind: "string", nullable: false}});
        new ComponentSchemaRegistry().register(schema);
        expect(() => new ComponentSchemaRegistry().register({...schema, create: () => Object.assign(new Mover(), {targets: [NULL_ENTITY]})}))
            .toThrow(`field "targets" does not fit kind "list": Scene field Mover.targets[0]: expected a string`);
    });

    test("aliases, field types and asset types are validated and refuse duplicates", () => {
        const registry = new ComponentSchemaRegistry();
        registry.registerFieldType(CURVE_TYPE);
        expect(() => registry.registerFieldType(CURVE_TYPE)).toThrow(`the field type "Curve" is already registered`);
        expect(() => registry.registerFieldType({...CURVE_TYPE, name: "Broken", decode: undefined as never})).toThrow("needs encode, decode and defaultValue functions");
        registry.registerFieldAlias("Percent", {options: PERCENT_OPTIONS});
        expect(() => registry.registerFieldAlias("Percent", {options: {}})).toThrow(`a field alias named "Percent" is already registered`);
        expect(() => registry.registerFieldAlias("Name", {kind: "string" as never, options: {}})).toThrow("must be a number or integer");
        registry.registerAssetType(MESH_ASSET_TYPE as AssetType);
        expect(() => registry.registerAssetType({...registry.assetType("mesh")!})).toThrow(`the asset type "mesh" is already registered`);
    });

    test("a registered resource becomes a data asset type", () => {
        const registry = new ComponentSchemaRegistry();
        registry.registerAssetType(MESH_ASSET_TYPE as AssetType);
        registry.registerResource(resourceSchema(Tuning, "Tuning").number("speed").build());
        const type = registry.assetType("Tuning")!;
        expect([type.fileSuffixes, type.isAsset(new Tuning()), type.isAsset(new Leftover())]).toEqual([[DATA_ASSET_FILE_SUFFIX], true, false]);
        expect(() => registry.registerResource(resourceSchema(Leftover, "mesh").number("level").build()))
            .toThrow(`the resource "mesh" would be a data asset type, but an asset type with that name is already registered`);
        expect(registry.resourceByName("mesh")).toBeUndefined();
    });
});

describe("generated registration", () => {
    const SPEED: FieldSchema = {key: "speed", kind: "number"};

    test("registers fields under a category, defers to a static schema and ignores a class registered before", () => {
        const registry = new ComponentSchemaRegistry();
        registry.registerGeneratedComponent(HandWritten, "HandWritten", [SPEED, {key: "secret", kind: "number"}]);
        expect(registry.byName("HandWritten")).toBe(HandWritten.schema);
        registry.registerGeneratedComponent(Plain, "Plain", [SPEED], {category: "Motion"});
        const plain = registry.byType(ComponentType.of(Plain))!;
        expect([plain.name, plain.category, plain.persistence, plain.inferred, plain.create() instanceof Plain]).toEqual(["Plain", "Motion", "fields", false, true]);
        registry.registerGeneratedResource(Leftover, "Leftover", [{key: "level", kind: "integer"}]);
        expect(registry.resourceByName("Leftover")!.create()).toBeInstanceOf(Leftover);
        expect([registry.hasComponentCtor(Plain), registry.hasComponentCtor(Mover), registry.hasResourceCtor(Leftover), registry.hasResourceCtor(Tuning)]).toEqual([true, false, true, false]);

        const warnings = consoleMessagesDuring("warn", () => {
            registry.registerGeneratedComponent(Plain, "PlainAgain", [{key: "speed", kind: "custom", typeName: "Gear"}]);
            registry.registerGeneratedResource(Leftover, "LeftoverAgain", []);
        });
        expect([warnings, registry.byName("PlainAgain"), registry.resourceByName("LeftoverAgain")]).toEqual([[], undefined, undefined]);
        expect(() => registry.registerGeneratedComponent(Mover, "Mover", [{key: "sped", kind: "number"}])).toThrow(`unknown field "sped"`);
    });

    test("leaves out custom fields of unregistered types, nested ones too, with one warning each", () => {
        const leftOut = (field: string, type: string) => `ComponentSchemaRegistry: left out the generated field ${field}: its custom field type "${type}" is not registered (registerFieldType)`;
        const registry = new ComponentSchemaRegistry();
        registry.registerFieldType(CURVE_TYPE);
        const warnings = consoleMessagesDuring("warn", () => {
            registry.registerGeneratedComponent(Mover, "Mover", [
                {key: "falloff", kind: "custom", typeName: "Curve"},
                {key: "speed", kind: "custom", typeName: "Gear"},
                {key: "spread", kind: "struct", typeName: "Range", fields: [{key: "min", kind: "number"}, {key: "max", kind: "custom", typeName: "Bound"}]},
                {key: "ranges", kind: "list", element: {kind: "custom", typeName: "Span"}},
            ]);
            registry.registerGeneratedResource(Tuning, "Tuning", [{key: "speed", kind: "custom", typeName: "Gear"}]);
        });
        expect(warnings).toEqual([leftOut("Mover.speed", "Gear"), leftOut("Mover.spread.max", "Bound"), leftOut("Mover.ranges[]", "Span"), leftOut("Tuning.speed", "Gear")]);
        expect(registry.byName("Mover")!.fields).toEqual([
            {key: "falloff", kind: "custom", typeName: "Curve"},
            {key: "spread", kind: "struct", typeName: "Range", fields: [{key: "min", kind: "number"}]},
        ]);
        expect(registry.resourceByName("Tuning")!.fields).toEqual([]);
    });
});
