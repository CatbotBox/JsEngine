import {createSystems} from "../../src/engine/core/createSystems";
import {ENTITY_INDEX_MASK} from "../../src/engine/core/entity";
import type {Entity} from "../../src/engine/core/entity";
import {EntityQuery} from "../../src/engine/core/entityQuery";
import type {ColumnSpan} from "../../src/engine/core/entityQueryStream";
import {World} from "../../src/engine/core/world";
import {MAT4_FLOATS_SHIFT, MAT4_TRANSLATION_X, MAT4_TRANSLATION_Y, MAT4_TRANSLATION_Z} from "../../src/engine/math/mat4Layout";
import {AABBCollider} from "../../src/engine/physics/aabbCollider";
import {PhysicsSystemGroup} from "../../src/engine/physics/physicsSystemGroup";
import {PHYSICS_SYSTEMS} from "../../src/engine/physics/physicsSystems";
import {PhysicsWorld} from "../../src/engine/physics/physicsWorld";
import {SphereCollider} from "../../src/engine/physics/sphereCollider";
import {MemoryPlatform} from "../../src/engine/testing/memoryPlatform";
import {LocalToWorld} from "../../src/engine/translation/localToWorld";
import type {ColliderSet} from "./colliderSet";
import {SHAPE_SPHERE} from "./colliderSet";

const UNNAMED = undefined;
const UNMAPPED = -1;

export class EcsScene {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly physics: PhysicsWorld;
    private readonly group: PhysicsSystemGroup;
    private readonly spheres = new EntityQuery(this.world, [SphereCollider, LocalToWorld]);
    private readonly aabbs = new EntityQuery(this.world, [AABBCollider, LocalToWorld]);
    private readonly sphereItems: Int32Array;
    private readonly aabbItems: Int32Array;
    private readonly itemOfIndex: Int32Array;
    private readonly entities: Entity[] = [];
    private rowItems: Int32Array;
    private itemOfSlot = new Int32Array(0);

    public constructor(private readonly set: ColliderSet) {
        createSystems(this.world, PHYSICS_SYSTEMS);
        const em = this.world.entityManager, entities = this.entities, sphereItems: number[] = [], aabbItems: number[] = [];
        for (let item = 0; item < set.count; item++) {
            const isSphere = set.shape[item] === SHAPE_SPHERE;
            const collider = isSphere ? new SphereCollider(set.radius[item]) : new AABBCollider(set.halfX[item], set.halfY[item], set.halfZ[item]);
            entities.push(em.createEntity(UNNAMED, [new LocalToWorld(), collider]));
            (isSphere ? sphereItems : aabbItems).push(item);
        }
        const highestIndex = entities.reduce((highest, entity) => Math.max(highest, entity & ENTITY_INDEX_MASK), 0);
        this.itemOfIndex = new Int32Array(highestIndex + 1);
        entities.forEach((entity, item) => this.itemOfIndex[entity & ENTITY_INDEX_MASK] = item);
        this.sphereItems = Int32Array.from(sphereItems);
        this.aabbItems = Int32Array.from(aabbItems);
        this.rowItems = this.sphereItems;
        this.physics = this.world.resources.getOrCreate(PhysicsWorld);
        this.group = this.world.getOrCreateSystem(PhysicsSystemGroup);
    }

    public writePositions(): void {
        this.rowItems = this.sphereItems;
        this.spheres.stream({write: {localToWorld: LocalToWorld}}).consumeSpans(this.writeSpan);
        this.rowItems = this.aabbItems;
        this.aabbs.stream({write: {localToWorld: LocalToWorld}}).consumeSpans(this.writeSpan);
    }

    public updatePhysics(): void {
        this.world.time.tickCount++;
        this.group.update();
        if (this.itemOfSlot.length < this.physics.hits.length) this.itemOfSlot = new Int32Array(this.physics.hits.length).fill(UNMAPPED);
    }

    private mappedItemOf(slot: number): number {
        return this.itemOfSlot[slot] = this.itemOfIndex[this.physics.entityOf(slot) & ENTITY_INDEX_MASK];
    }

    public itemOf(slot: number): number {
        const cached = this.itemOfSlot[slot];
        return cached === UNMAPPED ? this.mappedItemOf(slot) : cached;
    }

    public dispose(): void {
        for (const entity of this.entities) this.world.entityManager.destroyEntity(entity);
        this.world.stop();
    }

    private readonly writeSpan = (span: ColumnSpan<"localToWorld">): void => {
        const matrices = span.cols.localToWorld!, items = this.rowItems, set = this.set;
        for (let row = span.start; row < span.end; row++) {
            const item = items[row], o = row << MAT4_FLOATS_SHIFT;
            matrices[o + MAT4_TRANSLATION_X] = set.x[item];
            matrices[o + MAT4_TRANSLATION_Y] = set.y[item];
            matrices[o + MAT4_TRANSLATION_Z] = set.z[item];
        }
    };
}
