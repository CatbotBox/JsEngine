import {EASE_CURVE_ASSET_TYPE_NAME} from "../animation/easeCurveAssetType";
import {SPRITE_ANIMATION_ASSET_TYPE_NAME} from "../animation/spriteAnimationAssetType";
import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema, resourceSchema, structFields} from "../scene/componentSchemaBuilder";
import type {FieldSchema, StructFieldType} from "../scene/fieldSchema";
import type {SchemaEntry} from "../scene/schemaEntries";
import {ParticleAim} from "./particleAim";
import {ParticleEffect, ParticleEndColor, ParticleForces, ParticleLayer, ParticleRange, ParticleStart, ParticleTurn} from "./particleEffect";
import {PARTICLE_EFFECT_TYPE_NAME} from "./particleEffectFields";
import {ParticleEmitter} from "./particleEmitter";

const NON_NEGATIVE = {min: 0};
const FRACTION = {min: 0, max: 1};
const RANGE_OPTIONS = {typeName: "ParticleRange", create: () => new ParticleRange()};
const START_OPTIONS = {typeName: "ParticleStart", create: () => new ParticleStart()};
const FORCES_OPTIONS = {typeName: "ParticleForces", create: () => new ParticleForces()};
const TURN_OPTIONS = {typeName: "ParticleTurn", create: () => new ParticleTurn()};
const END_COLOR_OPTIONS = {typeName: "ParticleEndColor", create: () => new ParticleEndColor()};

function rangeFields(): readonly FieldSchema[] {
    return structFields<ParticleRange>().number("min").number("max").build();
}

function startFields(): readonly FieldSchema[] {
    return structFields<ParticleStart>().vec3("boxUnits")
        .enum("aim", {Fan: ParticleAim.Fan, Cone: ParticleAim.Cone, Ring: ParticleAim.Ring}).vec3("direction").number("spreadRad", {min: 0, max: Math.PI}).boolean("evenly")
        .struct("radiusUnits", rangeFields(), RANGE_OPTIONS).struct("speedUnitsPerSecond", rangeFields(), RANGE_OPTIONS)
        .vec3("minDriftUnitsPerSecond").vec3("maxDriftUnitsPerSecond").build();
}

function particleLayerType(): StructFieldType {
    return {
        kind: "struct",
        typeName: "ParticleLayer",
        fields: structFields<ParticleLayer>()
            .spriteImage("image").asset("frames", SPRITE_ANIMATION_ASSET_TYPE_NAME).boolean("facesCamera").mesh("mesh")
            .integer("burst", NON_NEGATIVE).number("perSecond", NON_NEGATIVE).struct("lifetimeMs", rangeFields(), RANGE_OPTIONS).vec3("offsetUnits")
            .nullableStruct("start", startFields(), START_OPTIONS)
            .nullableStruct("forces", structFields<ParticleForces>().vec3("gravityUnitsPerSecondSquared").number("dragPerSecond", NON_NEGATIVE)
                .nullableNumber("landsBelowUnits", NON_NEGATIVE).build(), FORCES_OPTIONS)
            .nullableStruct("turn", structFields<ParticleTurn>().struct("angleRad", rangeFields(), RANGE_OPTIONS)
                .struct("spinRadiansPerSecond", rangeFields(), RANGE_OPTIONS).boolean("alongFlight").build(), TURN_OPTIONS)
            .struct("scale", rangeFields(), RANGE_OPTIONS).asset("scaleOverLife", EASE_CURVE_ASSET_TYPE_NAME)
            .number("opacity", FRACTION).asset("opacityOverLife", EASE_CURVE_ASSET_TYPE_NAME)
            .list("colors", {kind: "rgb"})
            .nullableStruct("endColor", structFields<ParticleEndColor>().rgb("color").number("fraction", FRACTION).build(), END_COLOR_OPTIONS)
            .boolean("reports").build(),
        create: () => new ParticleLayer(),
    };
}

export const PARTICLE_EFFECT_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(ParticleEffect, PARTICLE_EFFECT_TYPE_NAME).integer("seed").integer("maxPerLayer", NON_NEGATIVE).list("layers", particleLayerType())
        .category(ENGINE_COMPONENT_CATEGORIES.rendering).build(),
};

export const PARTICLE_EMITTER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(ParticleEmitter, "ParticleEmitter").dataAsset("effect", ParticleEffect, PARTICLE_EFFECT_TYPE_NAME).boolean("playing").boolean("followed")
        .category(ENGINE_COMPONENT_CATEGORIES.rendering).build(),
};
