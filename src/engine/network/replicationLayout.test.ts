import {describe, expect, test} from "../testing/harness";
import {Component, NULL_ENTITY} from "../core";
import type {Entity} from "../core";
import {ComponentType} from "../core/componentType";
import {Vec2, Vec3, Vec4} from "../math/types/vec";
import {TextColor} from "../rendering/textColor";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalScale} from "../translation/localScale";
import {componentSchema} from "../scene/componentSchemaBuilder";
import type {ComponentSchemaBuilder} from "../scene/componentSchemaBuilder";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {fieldAlias} from "../scene/fieldSchema";
import type {ComponentSchema, ReplicatedFieldOptions} from "../scene/fieldSchema";
import type {Int} from "../scene/fieldTypeAliases";
import {fnv1a32} from "./fnv1a32";
import {GhostOwner} from "./ghostOwner";
import {NO_QUANTIZE_STEP, ReplicatedFieldEncoding, ReplicatedSlotBlend} from "./replicatedFieldLayout";
import {ReplicationLayout, ReplicationLayoutCache, replicationLayoutOf} from "./replicationLayout";

const Mood = {Calm: 0, Angry: 1} as const;
const RenamedMood = {Calm: 0, Furious: 1} as const;
type Mood = typeof Mood[keyof typeof Mood];

const FNV_OFFSET_BASIS = 0x811c9dc5;
const STEP = 0.5;
const OTHER_STEP = 0.25;
const NO_STEP = 0;
const NEGATIVE_STEP = -1;
const STEPPED: ReplicatedFieldOptions = {quantizeStep: STEP};
const INTERPOLATED: ReplicatedFieldOptions = {interpolate: true};
const COUNT_TYPE_NAME = "Count";
const POSITION_STEP = 0.03125;
const OTHER_POSITION_STEP = 0.0625;
const ENGINE_LOCAL_SCALE_INDEX = 4;

class Everything extends Component {
    public amount = 0;
    public maybeAmount: number | undefined = undefined;
    public count: Int = 0;
    public flag = false;
    public mood: Mood = Mood.Calm;
    public readonly offset = Vec2.alloc();
    public readonly position = Vec3.alloc();
    public readonly rotation = Vec4.alloc(0, 0, 0, 1);
    public tint = 0;
    public ink: TextColor = TextColor.DEFAULT;
    public label = "";
    public lines: string[] = [];
    public target: Entity = NULL_ENTITY;
}

class Zeta extends Component {
    public count: Int = 0;
    public label = "";
    public readonly heading = Vec4.alloc(0, 0, 0, 1);
    public speed = 0;
}

class Alpha extends Component {
    public mood: Mood = Mood.Calm;
    public readonly offset = Vec3.alloc();
    public flag = false;
}

class Probe extends Component {
    public a = 0;
    public b = 0;
    public mood: Mood = Mood.Calm;
}

function zetaSchema(): ComponentSchema {
    return componentSchema(Zeta, "Zeta").integer("count").replicated().string("label").rotation("heading").replicated({interpolate: true})
        .number("speed").replicated({quantizeStep: STEP}).build();
}

function alphaSchema(): ComponentSchema {
    return componentSchema(Alpha, "Alpha").enum("mood", Mood).replicated().vec3("offset").boolean("flag").replicated().build();
}

function registryOf(...schemas: ComponentSchema[]): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    for (const schema of schemas) registry.register(schema);
    return registry;
}

function probeHash(build: (builder: ComponentSchemaBuilder<Probe>) => ComponentSchemaBuilder<Probe>, name: string = "Probe"): number {
    const registry = new ComponentSchemaRegistry();
    registry.register(build(componentSchema(Probe, name)).build());
    return replicationLayoutOf(registry).hash;
}

describe("ReplicationLayout", () => {
    test("lists schemas with a replicated field sorted by name, their replicated fields in declaration order with slots", () => {
        const layout = replicationLayoutOf(registryOf(zetaSchema(), alphaSchema()));
        expect(layout.components.map(component => component.schema.name)).toEqual(["Alpha", "Zeta"]);
        expect(layout.components.map(component => component.index)).toEqual([0, 1]);
        const [alpha, zeta] = layout.components;
        expect(alpha.fields.map(field => [field.key, field.encoding, field.slotOffset, field.slotCount])).toEqual([
            ["mood", ReplicatedFieldEncoding.EnumIndex, 0, 1],
            ["flag", ReplicatedFieldEncoding.Boolean, 1, 1],
        ]);
        expect(alpha.slotCount).toBe(2);
        expect(alpha.fields[0].enumValues).toEqual([Mood.Calm, Mood.Angry]);
        expect(zeta.fields.map(field => [field.key, field.encoding, field.blend, field.slotOffset, field.slotCount, field.quantizeStep])).toEqual([
            ["count", ReplicatedFieldEncoding.ZigzagVarint, ReplicatedSlotBlend.Hold, 0, 1, NO_QUANTIZE_STEP],
            ["heading", ReplicatedFieldEncoding.Float32, ReplicatedSlotBlend.NormalizedLerp, 1, 4, NO_QUANTIZE_STEP],
            ["speed", ReplicatedFieldEncoding.QuantizedVarint, ReplicatedSlotBlend.Hold, 5, 1, STEP],
        ]);
        expect(zeta.slotCount).toBe(6);
        expect(layout.componentOf(ComponentType.of(Zeta))).toBe(zeta);
        expect(layout.componentOf(ComponentType.of(Probe))).toBeUndefined();
        expect(layout.componentAt(1)).toBe(zeta);
        expect(layout.componentAt(2)).toBeUndefined();
    });

    test("the canonical text names schemas, keys, kinds, enum members, steps and interpolation", () => {
        const layout = replicationLayoutOf(registryOf(zetaSchema(), alphaSchema()));
        expect(layout.canonicalText).toBe("Alpha(mood:enum=Calm,Angry;flag:boolean)|Zeta(count:integer;heading:rotation~;speed:number@0.5)");
        expect(layout.hash).toBe(fnv1a32(new TextEncoder().encode(layout.canonicalText)));
    });

    test("the engine layout holds the ghost owner, the teleport count and the transform, interpolated", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const layout = replicationLayoutOf(registry);
        expect(layout.canonicalText).toBe("GhostOwner(connectionId:integer)|GhostTeleport(count:integer)|LocalPosition(xyz:vec3~)|LocalRotation(xyzw:rotation~)|LocalScale(xyz:vec3~)");
        expect(layout.componentOf(ComponentType.of(GhostOwner))?.fields[0].blend).toBe(ReplicatedSlotBlend.Hold);
        expect(layout.componentOf(ComponentType.of(LocalPosition))?.fields[0].blend).toBe(ReplicatedSlotBlend.Lerp);
        expect(layout.componentOf(ComponentType.of(LocalRotation))?.fields[0].blend).toBe(ReplicatedSlotBlend.NormalizedLerp);
        expect(layout.componentOf(ComponentType.of(LocalScale))?.index).toBe(ENGINE_LOCAL_SCALE_INDEX);
    });

    test("an empty layout, with or without a registry, hashes to the FNV-1a offset basis", () => {
        expect(replicationLayoutOf(undefined).hash).toBe(FNV_OFFSET_BASIS);
        expect(replicationLayoutOf(new ComponentSchemaRegistry()).hash).toBe(FNV_OFFSET_BASIS);
        expect(new ReplicationLayout([]).components).toEqual([]);
    });

    test("the hash is stable across registries and registration order", () => {
        const first = replicationLayoutOf(registryOf(zetaSchema(), alphaSchema())).hash;
        const second = replicationLayoutOf(registryOf(alphaSchema(), zetaSchema())).hash;
        expect(second).toBe(first);
    });

    test("the hash changes with a schema name, key, kind, enum member, quantizeStep or interpolate", () => {
        const base = probeHash(builder => builder.number("a").replicated());
        const variants = [
            probeHash(builder => builder.number("a").replicated(), "Renamed"),
            probeHash(builder => builder.number("b").replicated()),
            probeHash(builder => builder.integer("a").replicated()),
            probeHash(builder => builder.number("a").replicated({quantizeStep: STEP})),
            probeHash(builder => builder.number("a").replicated({interpolate: true})),
            probeHash(builder => builder.number("a").replicated().number("b")),
        ];
        expect(variants.map(hash => hash === base)).toEqual([false, false, false, false, false, true]);
        expect(probeHash(builder => builder.number("a").replicated({quantizeStep: STEP})))
            .not.toBe(probeHash(builder => builder.number("a").replicated({quantizeStep: OTHER_STEP})));
        expect(probeHash(builder => builder.enum("mood", Mood).replicated()))
            .not.toBe(probeHash(builder => builder.enum("mood", RenamedMood).replicated()));
    });

    test("the cache rebuilds only for another registry, one that gained schemas, or another position step", () => {
        const cache = new ReplicationLayoutCache();
        const registry = registryOf(zetaSchema());
        const first = cache.layoutFor(registry);
        expect(cache.layoutFor(registry)).toBe(first);
        registry.register(alphaSchema());
        const grown = cache.layoutFor(registry);
        expect(grown).not.toBe(first);
        expect(grown.components.length).toBe(2);
        const stepped = cache.layoutFor(registry, POSITION_STEP);
        expect(stepped).not.toBe(grown);
        expect(stepped.positionQuantizeStep).toBe(POSITION_STEP);
        expect(cache.layoutFor(registry, POSITION_STEP)).toBe(stepped);
        expect(cache.layoutFor(undefined).hash).toBe(FNV_OFFSET_BASIS);
    });

    test("components sit one after another in the layout's slot space", () => {
        const layout = replicationLayoutOf(registryOf(zetaSchema(), alphaSchema()));
        expect(layout.components.map(component => [component.slotOffset, component.slotCount])).toEqual([[0, 2], [2, 6]]);
        expect(layout.slotCount).toBe(8);
        expect(replicationLayoutOf(undefined).slotCount).toBe(0);
    });
});

describe("NetworkSettings.positionQuantizeStep in the layout", () => {
    function engineLayout(positionQuantizeStep?: number): ReplicationLayout {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        return replicationLayoutOf(registry, positionQuantizeStep);
    }

    test("0 keeps LocalPosition.xyz exact f32; a step quantizes that field only, like a quantizeStep mark", () => {
        expect(engineLayout(NO_STEP).canonicalText).toBe(engineLayout().canonicalText);
        const stepped = engineLayout(POSITION_STEP);
        expect(stepped.canonicalText).toBe(`GhostOwner(connectionId:integer)|GhostTeleport(count:integer)|LocalPosition(xyz:vec3@${POSITION_STEP}~)|LocalRotation(xyzw:rotation~)|LocalScale(xyz:vec3~)`);
        const position = stepped.componentOf(ComponentType.of(LocalPosition))!.fields[0];
        expect([position.encoding, position.quantizeStep, position.blend]).toEqual([ReplicatedFieldEncoding.QuantizedVarint, POSITION_STEP, ReplicatedSlotBlend.Lerp]);
        expect(stepped.componentOf(ComponentType.of(LocalScale))!.fields[0].encoding).toBe(ReplicatedFieldEncoding.Float32);
        expect(stepped.componentOf(ComponentType.of(LocalRotation))!.fields[0].encoding).toBe(ReplicatedFieldEncoding.Float32);
    });

    test("the step is part of the handshake hash", () => {
        const hashes = [engineLayout().hash, engineLayout(POSITION_STEP).hash, engineLayout(OTHER_POSITION_STEP).hash];
        expect(new Set(hashes).size).toBe(hashes.length);
        expect(engineLayout(POSITION_STEP).hash).toBe(engineLayout(POSITION_STEP).hash);
    });

    test("a layout without a replicated LocalPosition ignores the step", () => {
        expect(replicationLayoutOf(registryOf(zetaSchema()), POSITION_STEP).hash).toBe(replicationLayoutOf(registryOf(zetaSchema())).hash);
    });

    test("a negative or non-finite step throws naming the setting", () => {
        expect(() => engineLayout(NEGATIVE_STEP)).toThrow("NetworkSettings.positionQuantizeStep must be 0 (exact f32) or a positive number of units, got -1");
        expect(() => engineLayout(Number.NaN)).toThrow("got NaN");
        expect(() => engineLayout(Number.POSITIVE_INFINITY)).toThrow("got Infinity");
    });
});

function everything(): ComponentSchemaBuilder<Everything> {
    return componentSchema(Everything, "Everything");
}

function layoutAfterRegistering(builder: ComponentSchemaBuilder<Everything>, registry: ComponentSchemaRegistry = new ComponentSchemaRegistry()): () => ReplicationLayout {
    registry.register(builder.build());
    return () => replicationLayoutOf(registry);
}

describe("replicated field rules", () => {
    test("every replicable kind lays out, number-like kinds with quantizeStep and interpolate, and options are normalized", () => {
        const registry = new ComponentSchemaRegistry();
        registry.register(everything()
            .number("amount").replicated({quantizeStep: STEP, interpolate: true})
            .integer("count").replicated()
            .boolean("flag").replicated()
            .enum("mood", Mood).replicated()
            .vec2("offset").replicated(STEPPED)
            .vec3("position").replicated(INTERPOLATED)
            .rotation("rotation").replicated({quantizeStep: STEP, interpolate: true})
            .rgb("tint").replicated()
            .textColor("ink").replicated()
            .build());
        const fields = replicationLayoutOf(registry).components[0].fields;
        expect(fields.map(field => [field.key, field.quantizeStep, field.interpolate])).toEqual([
            ["amount", STEP, true],
            ["count", NO_QUANTIZE_STEP, false],
            ["flag", NO_QUANTIZE_STEP, false],
            ["mood", NO_QUANTIZE_STEP, false],
            ["offset", STEP, false],
            ["position", NO_QUANTIZE_STEP, true],
            ["rotation", STEP, true],
            ["tint", NO_QUANTIZE_STEP, false],
            ["ink", NO_QUANTIZE_STEP, false],
        ]);
        expect(fields.map(field => field.encoding)).toEqual([
            ReplicatedFieldEncoding.QuantizedVarint,
            ReplicatedFieldEncoding.ZigzagVarint,
            ReplicatedFieldEncoding.Boolean,
            ReplicatedFieldEncoding.EnumIndex,
            ReplicatedFieldEncoding.QuantizedVarint,
            ReplicatedFieldEncoding.Float32,
            ReplicatedFieldEncoding.QuantizedVarint,
            ReplicatedFieldEncoding.Rgb,
            ReplicatedFieldEncoding.TextColor,
        ]);
    });

    test("a kind that cannot replicate throws naming the schema, field and kind", () => {
        expect(layoutAfterRegistering(everything().string("label").replicated()))
            .toThrow(`Component schema "Everything": field "label" of kind "string" cannot be replicated (replicable kinds: number, integer, boolean, enum, vec2, vec3, rotation, rgb, textColor)`);
        expect(layoutAfterRegistering(everything().textLines("lines").replicated())).toThrow(`field "lines" of kind "textLines" cannot be replicated`);
        expect(layoutAfterRegistering(everything().entity("target").replicated())).toThrow(`field "target" of kind "entity" cannot be replicated`);
        expect(layoutAfterRegistering(everything().nullableNumber("maybeAmount").replicated()))
            .toThrow(`Component schema "Everything": field "maybeAmount" of kind "number" is nullable and cannot be replicated`);
    });

    test("quantizeStep only on number, vec2, vec3 and rotation, and only above 0", () => {
        expect(layoutAfterRegistering(everything().integer("count").replicated(STEPPED)))
            .toThrow(`Component schema "Everything": field "count" of kind "integer" cannot take quantizeStep (only number, vec2, vec3, rotation)`);
        expect(layoutAfterRegistering(everything().boolean("flag").replicated(STEPPED))).toThrow(`field "flag" of kind "boolean" cannot take quantizeStep`);
        expect(layoutAfterRegistering(everything().rgb("tint").replicated(STEPPED))).toThrow(`field "tint" of kind "rgb" cannot take quantizeStep`);
        expect(layoutAfterRegistering(everything().number("amount").replicated({quantizeStep: NO_STEP}))).toThrow(`field "amount" of kind "number" needs a quantizeStep above 0, got 0`);
        expect(layoutAfterRegistering(everything().number("amount").replicated({quantizeStep: NEGATIVE_STEP}))).toThrow("needs a quantizeStep above 0, got -1");
        expect(layoutAfterRegistering(everything().number("amount").replicated({quantizeStep: Number.NaN}))).toThrow("needs a quantizeStep above 0, got NaN");
    });

    test("interpolate only on number, vec2, vec3 and rotation", () => {
        expect(layoutAfterRegistering(everything().integer("count").replicated(INTERPOLATED)))
            .toThrow(`Component schema "Everything": field "count" of kind "integer" cannot interpolate (only number, vec2, vec3, rotation)`);
        expect(layoutAfterRegistering(everything().enum("mood", Mood).replicated(INTERPOLATED))).toThrow(`field "mood" of kind "enum" cannot interpolate`);
        expect(layoutAfterRegistering(everything().textColor("ink").replicated(INTERPOLATED))).toThrow(`field "ink" of kind "textColor" cannot interpolate`);
    });

    test("the rules apply to the kind left after alias resolution", () => {
        const registry = new ComponentSchemaRegistry();
        registry.registerFieldAlias(COUNT_TYPE_NAME, fieldAlias({}, "integer"));
        expect(layoutAfterRegistering(everything().number("amount", {typeName: COUNT_TYPE_NAME}).replicated(STEPPED), registry))
            .toThrow(`Component schema "Everything": field "amount" of kind "integer" cannot take quantizeStep (only number, vec2, vec3, rotation)`);
    });
});
