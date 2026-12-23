import {ENGINE_COMPONENT_CATEGORIES} from "../scene/componentCategories";
import {componentSchema, resourceSchema} from "../scene/componentSchemaBuilder";
import type {IntegerFieldBuildOptions, NumberFieldBuildOptions} from "../scene/componentSchemaBuilder";
import type {SchemaEntry} from "../scene/schemaEntries";
import {AABBCollider} from "./aabbCollider";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {CapsuleCollider} from "./capsuleCollider";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {Sleeping} from "./sleeping";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const NON_NEGATIVE: NumberFieldBuildOptions = {min: 0};
const COLLIDER_SIZE: NumberFieldBuildOptions = {...NON_NEGATIVE, float32: true};
const AT_LEAST_ONE: IntegerFieldBuildOptions = {min: 1};

export const SPHERE_COLLIDER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(SphereCollider, "SphereCollider").number("radiusUnits", COLLIDER_SIZE)
        .category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};

export const AABB_COLLIDER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(AABBCollider, "AABBCollider")
        .number("halfExtentX", COLLIDER_SIZE).number("halfExtentY", COLLIDER_SIZE).number("halfExtentZ", COLLIDER_SIZE)
        .category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};

export const BOX_COLLIDER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(BoxCollider, "BoxCollider")
        .number("halfExtentX", COLLIDER_SIZE).number("halfExtentY", COLLIDER_SIZE).number("halfExtentZ", COLLIDER_SIZE)
        .category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};

export const CAPSULE_COLLIDER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(CapsuleCollider, "CapsuleCollider").number("radiusUnits", COLLIDER_SIZE).number("halfHeightUnits", COLLIDER_SIZE)
        .category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};

export const PHYSICS_BODY_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(PhysicsBody, "PhysicsBody").enum("motionType", {
        Static: BodyMotionType.Static,
        Kinematic: BodyMotionType.Kinematic,
        Dynamic: BodyMotionType.Dynamic,
    }).number("gravityFactor").number("linearDampingPerSecond", NON_NEGATIVE).number("angularDampingPerSecond", NON_NEGATIVE)
        .number("mass", NON_NEGATIVE).number("friction", NON_NEGATIVE).number("restitution", NON_NEGATIVE).boolean("canSleep")
        .category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};

export const TRIGGER_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(Trigger, "Trigger").category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};

export const SLEEPING_SCHEMA_ENTRY: SchemaEntry = {
    kind: "componentSchema",
    build: () => componentSchema(Sleeping, "Sleeping").category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};

export const PHYSICS_SETTINGS_SCHEMA_ENTRY: SchemaEntry = {
    kind: "resourceSchema",
    build: () => resourceSchema(PhysicsSettings, "PhysicsSettings").boolean("ignoreZ").vec3("gravityUnitsPerSecondSquared")
        .integer("solverSubsteps", AT_LEAST_ONE).number("contactHertz", NON_NEGATIVE).number("contactDampingRatio", NON_NEGATIVE)
        .number("contactSlopUnits", NON_NEGATIVE).number("maxContactPushUnitsPerSecond", NON_NEGATIVE)
        .number("restitutionThresholdUnitsPerSecond", NON_NEGATIVE).boolean("sleepingEnabled").number("sleepBelowUnitsPerSecond", NON_NEGATIVE)
        .number("sleepBelowRadiansPerSecond", NON_NEGATIVE).number("secondsToSleep", NON_NEGATIVE)
        .category(ENGINE_COMPONENT_CATEGORIES.physics).build(),
};
