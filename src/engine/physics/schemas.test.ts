import {describe, expect, test} from "../testing/harness";
import {MemoryFileSource, MemoryPlatform} from "../testing/memoryPlatform";
import {engineRegistry} from "../testing/engineRegistry";
import {ComponentType} from "../core/componentType";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, parseDataAssetDocument} from "../scene/dataAssetDocument";
import {dataAssetsOf, serializeDataAsset} from "../scene/dataAssets";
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
const HEAVY_MASS = 5;
const ICE_FRICTION = 0.05;
const BOUNCY_RESTITUTION = 0.8;
const NEVER_SLEEPS = false;
const ANGULAR_DAMPING_PER_SECOND = 3;
const TUNED_FIELDS = {
    ignoreZ: true, gravityUnitsPerSecondSquared: [0, 0, -4],
    solverSubsteps: 2, contactHertz: 20, contactDampingRatio: 1, contactSlopUnits: 0.02, maxContactPushUnitsPerSecond: 1.5, restitutionThresholdUnitsPerSecond: 2,
    sleepingEnabled: false, sleepBelowUnitsPerSecond: 0.06, sleepBelowRadiansPerSecond: 0.1, secondsToSleep: 2,
};
const DEFAULT_FIELDS = {
    ignoreZ: false, gravityUnitsPerSecondSquared: [0, -9.81, 0],
    solverSubsteps: 5, contactHertz: 50, contactDampingRatio: 10, contactSlopUnits: 0.005, maxContactPushUnitsPerSecond: 3, restitutionThresholdUnitsPerSecond: 1,
    sleepingEnabled: true, sleepBelowUnitsPerSecond: 0.05, sleepBelowRadiansPerSecond: 2 * Math.PI / 180, secondsToSleep: 0.5,
};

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
        expect(registry.byType(ComponentType.of(CapsuleCollider))!.fields.map(field => field.kind === "number" ? [field.key, field.options] : [field.key])).toEqual([
            ["radiusUnits", {min: 0}], ["halfHeightUnits", {min: 0}],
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

    test("PhysicsSettings loads every field from a data asset and saves it back, and fields left out keep their defaults", () => {
        const registry = engineRegistry(), schema = registry.resourceByName(PHYSICS_SETTINGS_TYPE)!, settings = settingsFrom(TUNED_FIELDS);
        const saved = (from: PhysicsSettings) => parseDataAssetDocument(serializeDataAsset(registry, from)).fields;
        expect({...settings, gravityUnitsPerSecondSquared: Vec.toArray(settings.gravityUnitsPerSecondSquared)}).toEqual(TUNED_FIELDS);
        expect(saved(settings)).toEqual(TUNED_FIELDS);
        expect(saved(settingsFrom({}))).toEqual(DEFAULT_FIELDS);
        expect(schema.category).toBe(PHYSICS_CATEGORY);
        expect(schema.fields.flatMap(field => field.kind === "integer" ? [[field.key, field.options]] : [])).toEqual([["solverSubsteps", {min: 1}]]);
    });
});
