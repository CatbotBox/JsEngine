import {describe, expect, test} from "../testing/harness";
import {MemoryFileSource, MemoryPlatform} from "../testing/memoryPlatform";
import {ComponentType} from "../core/componentType";
import {World} from "../core/world";
import {shortestFloat32} from "../math/shortestFloat32";
import {Vec} from "../math/types/vec";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, parseDataAssetDocument} from "../scene/dataAssetDocument";
import {dataAssetsOf, serializeDataAsset} from "../scene/dataAssets";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {parseSceneDocument} from "../scene/sceneDocument";
import {serializeWorld} from "../scene/sceneSerialization";
import {deserializeInto} from "../scene/sceneDeserialization";
import {AABBCollider} from "./aabbCollider";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {CapsuleCollider} from "./capsuleCollider";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {Sleeping} from "./sleeping";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const PHYSICS_CATEGORY = "Physics";
const PHYSICS_SETTINGS_TYPE = "PhysicsSettings";
const SETTINGS_PATH = "assets/physics.asset.json";
const HALF_GRAVITY = 0.5;
const DAMPING_PER_SECOND = 2;
const SIDEWAYS_GRAVITY: readonly number[] = [0, 0, -4];
const HEAVY_MASS = 5;
const ICE_FRICTION = 0.05;
const BOUNCY_RESTITUTION = 0.8;
const NEVER_SLEEPS = false;
const ANGULAR_DAMPING_PER_SECOND = 3;
const FEW_SOLVER_SUBSTEPS = 2;
const SOFT_CONTACT_HERTZ = 20;
const LIGHT_CONTACT_DAMPING_RATIO = 1;
const LOOSE_CONTACT_SLOP_UNITS = 0.02;
const GENTLE_PUSH_UNITS_PER_SECOND = 1.5;
const HIGH_RESTITUTION_THRESHOLD_UNITS_PER_SECOND = 2;
const SLEEPING_OFF = false;
const SLEEP_BELOW_UNITS_PER_SECOND = 0.05;
const SLEEP_BELOW_RADIANS_PER_SECOND = 0.1;
const SECONDS_TO_SLEEP = 2;
const SOLVER_FIELDS = {
    solverSubsteps: FEW_SOLVER_SUBSTEPS,
    contactHertz: SOFT_CONTACT_HERTZ,
    contactDampingRatio: LIGHT_CONTACT_DAMPING_RATIO,
    contactSlopUnits: LOOSE_CONTACT_SLOP_UNITS,
    maxContactPushUnitsPerSecond: GENTLE_PUSH_UNITS_PER_SECOND,
    restitutionThresholdUnitsPerSecond: HIGH_RESTITUTION_THRESHOLD_UNITS_PER_SECOND,
};
const SLEEP_FIELDS = {
    sleepingEnabled: SLEEPING_OFF,
    sleepBelowUnitsPerSecond: SLEEP_BELOW_UNITS_PER_SECOND,
    sleepBelowRadiansPerSecond: SLEEP_BELOW_RADIANS_PER_SECOND,
    secondsToSleep: SECONDS_TO_SLEEP,
};
const DEFAULT_SOLVER_FIELDS = {solverSubsteps: 5, contactHertz: 50, contactDampingRatio: 10, contactSlopUnits: 0.005, maxContactPushUnitsPerSecond: 3, restitutionThresholdUnitsPerSecond: 1};
const DEFAULT_SLEEP_FIELDS = {sleepingEnabled: true, sleepBelowUnitsPerSecond: 0.05, sleepBelowRadiansPerSecond: 2 * Math.PI / 180, secondsToSleep: 0.5};
const SAVED_DEFAULT_GRAVITY = Vec.toArray(new PhysicsSettings().gravityUnitsPerSecondSquared).map(shortestFloat32);

function engineRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return registry;
}

function newWorld(): World {
    return new World({platform: new MemoryPlatform()});
}

function kinematicBody(): PhysicsBody {
    const body = new PhysicsBody(BodyMotionType.Kinematic);
    body.gravityFactor = HALF_GRAVITY;
    body.linearDampingPerSecond = DAMPING_PER_SECOND;
    body.angularDampingPerSecond = ANGULAR_DAMPING_PER_SECOND;
    body.mass = HEAVY_MASS;
    body.friction = ICE_FRICTION;
    body.restitution = BOUNCY_RESTITUTION;
    body.canSleep = NEVER_SLEEPS;
    return body;
}

function settingsFrom(fields: object): PhysicsSettings {
    const registry = engineRegistry();
    const asset = {format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: PHYSICS_SETTINGS_TYPE, fields};
    const world = new World({platform: new MemoryPlatform({fileSource: new MemoryFileSource({[SETTINGS_PATH]: JSON.stringify(asset)})})});
    return dataAssetsOf(world, registry).load(SETTINGS_PATH, PhysicsSettings);
}

describe("physics schemas", () => {
    test("the engine registers the colliders, the body, the trigger and the sleeping tag under Physics", () => {
        const registry = engineRegistry();
        for (const ctor of [SphereCollider, AABBCollider, BoxCollider, CapsuleCollider, PhysicsBody, Trigger, Sleeping]) {
            expect(registry.byType(ComponentType.of(ctor))!.category).toBe(PHYSICS_CATEGORY);
        }
        expect(registry.byType(ComponentType.of(SphereCollider))!.fields.map(field => field.key)).toEqual(["radiusUnits"]);
        expect(registry.byType(ComponentType.of(BoxCollider))!.fields.map(field => field.key)).toEqual(["halfExtentX", "halfExtentY", "halfExtentZ"]);
        expect(registry.byType(ComponentType.of(CapsuleCollider))!.fields.map(field => field.kind === "number" ? [field.key, field.options] : [field.key])).toEqual([
            ["radiusUnits", {min: 0}], ["halfHeightUnits", {min: 0}],
        ]);
        expect(registry.byType(ComponentType.of(PhysicsBody))!.fields.map(field => field.key)).toEqual([
            "motionType", "gravityFactor", "linearDampingPerSecond", "angularDampingPerSecond", "mass", "friction", "restitution", "canSleep",
        ]);
        expect(registry.byType(ComponentType.of(Trigger))!.fields).toEqual([]);
        expect(registry.byType(ComponentType.of(Sleeping))!.fields).toEqual([]);
    });

    test("a body with collider children round-trips through a scene document", () => {
        const registry = engineRegistry(), source = newWorld();
        source.entityManager.createEntity("body", [new PhysicsBody(), new SphereCollider(2)]);
        source.entityManager.createEntity("aabb", [new AABBCollider(1, 2, 3)]);
        source.entityManager.createEntity("box", [new BoxCollider(4, 5, 6)]);
        source.entityManager.createEntity("kinematic", [kinematicBody()]);
        source.entityManager.createEntity("capsule", [new CapsuleCollider(0.25, 1.5)]);
        const saved = serializeWorld(source, registry);
        expect(saved.document.entities.slice(0, 3).map(entity => entity.components.SphereCollider ?? entity.components.AABBCollider ?? entity.components.BoxCollider)).toEqual([
            {radiusUnits: 2}, {halfExtentX: 1, halfExtentY: 2, halfExtentZ: 3}, {halfExtentX: 4, halfExtentY: 5, halfExtentZ: 6},
        ]);
        expect(saved.document.entities[4].components.CapsuleCollider).toEqual({radiusUnits: 0.25, halfHeightUnits: 1.5});
        expect(saved.document.entities[0].components.PhysicsBody).toEqual({
            motionType: "Dynamic", gravityFactor: 1, linearDampingPerSecond: 0, angularDampingPerSecond: 0, mass: 1, friction: 0.6, restitution: 0, canSleep: true,
        });
        expect(saved.document.entities[3].components.PhysicsBody).toEqual({
            motionType: "Kinematic", gravityFactor: HALF_GRAVITY, linearDampingPerSecond: DAMPING_PER_SECOND,
            angularDampingPerSecond: ANGULAR_DAMPING_PER_SECOND, mass: HEAVY_MASS, friction: ICE_FRICTION, restitution: BOUNCY_RESTITUTION, canSleep: NEVER_SLEEPS,
        });

        const target = newWorld();
        deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)));
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });

    test("PhysicsSettings loads ignoreZ and gravity from a data asset and saves them back", () => {
        const registry = engineRegistry();
        const settings = settingsFrom({ignoreZ: true, gravityUnitsPerSecondSquared: SIDEWAYS_GRAVITY});
        expect(settings.ignoreZ).toBe(true);
        expect(Vec.toArray(settings.gravityUnitsPerSecondSquared)).toEqual([...SIDEWAYS_GRAVITY]);
        expect(parseDataAssetDocument(serializeDataAsset(registry, settings)).fields).toEqual({
            ignoreZ: true, gravityUnitsPerSecondSquared: SIDEWAYS_GRAVITY, ...DEFAULT_SOLVER_FIELDS, ...DEFAULT_SLEEP_FIELDS,
        });
        expect(parseDataAssetDocument(serializeDataAsset(registry, new PhysicsSettings())).fields).toEqual({
            ignoreZ: false, gravityUnitsPerSecondSquared: SAVED_DEFAULT_GRAVITY, ...DEFAULT_SOLVER_FIELDS, ...DEFAULT_SLEEP_FIELDS,
        });
        expect(registry.resourceByName(PHYSICS_SETTINGS_TYPE)!.category).toBe(PHYSICS_CATEGORY);
    });

    test("PhysicsSettings loads the solver tuning from a data asset and saves it back", () => {
        const registry = engineRegistry(), settings = settingsFrom(SOLVER_FIELDS);
        expect([settings.solverSubsteps, settings.contactHertz, settings.contactDampingRatio, settings.contactSlopUnits, settings.maxContactPushUnitsPerSecond,
            settings.restitutionThresholdUnitsPerSecond]).toEqual([
            FEW_SOLVER_SUBSTEPS, SOFT_CONTACT_HERTZ, LIGHT_CONTACT_DAMPING_RATIO, LOOSE_CONTACT_SLOP_UNITS, GENTLE_PUSH_UNITS_PER_SECOND, HIGH_RESTITUTION_THRESHOLD_UNITS_PER_SECOND,
        ]);
        expect(parseDataAssetDocument(serializeDataAsset(registry, settings)).fields).toEqual({
            ignoreZ: false, gravityUnitsPerSecondSquared: SAVED_DEFAULT_GRAVITY, ...SOLVER_FIELDS, ...DEFAULT_SLEEP_FIELDS,
        });
        const integerFields = registry.resourceByName(PHYSICS_SETTINGS_TYPE)!.fields.flatMap(field => field.kind === "integer" ? [[field.key, field.options]] : []);
        expect(integerFields).toEqual([["solverSubsteps", {min: 1}]]);
    });

    test("PhysicsSettings loads the sleep settings from a data asset and saves them back", () => {
        const registry = engineRegistry(), settings = settingsFrom(SLEEP_FIELDS);
        expect([settings.sleepingEnabled, settings.sleepBelowUnitsPerSecond, settings.sleepBelowRadiansPerSecond, settings.secondsToSleep]).toEqual([
            SLEEPING_OFF, SLEEP_BELOW_UNITS_PER_SECOND, SLEEP_BELOW_RADIANS_PER_SECOND, SECONDS_TO_SLEEP,
        ]);
        expect(parseDataAssetDocument(serializeDataAsset(registry, settings)).fields).toEqual({
            ignoreZ: false, gravityUnitsPerSecondSquared: SAVED_DEFAULT_GRAVITY, ...DEFAULT_SOLVER_FIELDS, ...SLEEP_FIELDS,
        });
    });

    test("PhysicsSettings without a gravity field keeps the default gravity", () => {
        expect(Vec.toArray(settingsFrom({ignoreZ: false}).gravityUnitsPerSecondSquared)).toEqual(Vec.toArray(new PhysicsSettings().gravityUnitsPerSecondSquared));
    });
});
