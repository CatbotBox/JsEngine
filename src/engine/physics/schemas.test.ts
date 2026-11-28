import {describe, expect, test} from "../testing/harness";
import {MemoryFileSource, MemoryPlatform} from "../testing/memoryPlatform";
import {ComponentType} from "../core/componentType";
import {World} from "../core/world";
import {Vec} from "../math/types/vec";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, parseDataAssetDocument} from "../scene/dataAssetDocument";
import {dataAssetsOf, serializeDataAsset} from "../scene/dataAssets";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {parseSceneDocument} from "../scene/sceneDocument";
import {deserializeInto, serializeWorld} from "../scene/sceneSerialization";
import {AABBCollider} from "./aabbCollider";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {PhysicsBody} from "./physicsBody";
import {PhysicsSettings} from "./physicsSettings";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const PHYSICS_CATEGORY = "Physics";
const PHYSICS_SETTINGS_TYPE = "PhysicsSettings";
const SETTINGS_PATH = "assets/physics.asset.json";
const HALF_GRAVITY = 0.5;
const DAMPING_PER_SECOND = 2;
const SIDEWAYS_GRAVITY: readonly number[] = [0, 0, -4];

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
    return body;
}

function settingsFrom(fields: object): PhysicsSettings {
    const registry = engineRegistry();
    const asset = {format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: PHYSICS_SETTINGS_TYPE, fields};
    const world = new World({platform: new MemoryPlatform({fileSource: new MemoryFileSource({[SETTINGS_PATH]: JSON.stringify(asset)})})});
    return dataAssetsOf(world, registry).load(SETTINGS_PATH, PhysicsSettings);
}

describe("physics schemas", () => {
    test("the engine registers the colliders, the body and the trigger under Physics", () => {
        const registry = engineRegistry();
        for (const ctor of [SphereCollider, AABBCollider, BoxCollider, PhysicsBody, Trigger]) {
            expect(registry.byType(ComponentType.of(ctor))!.category).toBe(PHYSICS_CATEGORY);
        }
        expect(registry.byType(ComponentType.of(SphereCollider))!.fields.map(field => field.key)).toEqual(["radiusUnits"]);
        expect(registry.byType(ComponentType.of(BoxCollider))!.fields.map(field => field.key)).toEqual(["halfExtentX", "halfExtentY", "halfExtentZ"]);
        expect(registry.byType(ComponentType.of(PhysicsBody))!.fields.map(field => field.key)).toEqual(["motionType", "gravityFactor", "linearDampingPerSecond"]);
        expect(registry.byType(ComponentType.of(Trigger))!.fields).toEqual([]);
    });

    test("a body with collider children round-trips through a scene document", () => {
        const registry = engineRegistry(), source = newWorld();
        source.entityManager.createEntity("body", [new PhysicsBody(), new SphereCollider(2)]);
        source.entityManager.createEntity("aabb", [new AABBCollider(1, 2, 3)]);
        source.entityManager.createEntity("box", [new BoxCollider(4, 5, 6)]);
        source.entityManager.createEntity("kinematic", [kinematicBody()]);
        const saved = serializeWorld(source, registry);
        expect(saved.document.entities.slice(0, 3).map(entity => entity.components.SphereCollider ?? entity.components.AABBCollider ?? entity.components.BoxCollider)).toEqual([
            {radiusUnits: 2}, {halfExtentX: 1, halfExtentY: 2, halfExtentZ: 3}, {halfExtentX: 4, halfExtentY: 5, halfExtentZ: 6},
        ]);
        expect(saved.document.entities[0].components.PhysicsBody).toEqual({motionType: "Dynamic", gravityFactor: 1, linearDampingPerSecond: 0});
        expect(saved.document.entities[3].components.PhysicsBody).toEqual({motionType: "Kinematic", gravityFactor: HALF_GRAVITY, linearDampingPerSecond: DAMPING_PER_SECOND});

        const target = newWorld();
        deserializeInto(target, registry, parseSceneDocument(JSON.stringify(saved.document)));
        expect(serializeWorld(target, registry).document).toEqual(saved.document);
    });

    test("PhysicsSettings loads ignoreZ and gravity from a data asset and saves them back", () => {
        const registry = engineRegistry();
        const settings = settingsFrom({ignoreZ: true, gravityUnitsPerSecondSquared: SIDEWAYS_GRAVITY});
        expect(settings.ignoreZ).toBe(true);
        expect(Vec.toArray(settings.gravityUnitsPerSecondSquared)).toEqual([...SIDEWAYS_GRAVITY]);
        expect(parseDataAssetDocument(serializeDataAsset(registry, settings)).fields).toEqual({ignoreZ: true, gravityUnitsPerSecondSquared: SIDEWAYS_GRAVITY});
        expect(parseDataAssetDocument(serializeDataAsset(registry, new PhysicsSettings())).fields).toEqual({
            ignoreZ: false, gravityUnitsPerSecondSquared: Vec.toArray(new PhysicsSettings().gravityUnitsPerSecondSquared),
        });
        expect(registry.resourceByName(PHYSICS_SETTINGS_TYPE)!.category).toBe(PHYSICS_CATEGORY);
    });

    test("PhysicsSettings without a gravity field keeps the default gravity", () => {
        expect(Vec.toArray(settingsFrom({ignoreZ: false}).gravityUnitsPerSecondSquared)).toEqual(Vec.toArray(new PhysicsSettings().gravityUnitsPerSecondSquared));
    });
});
