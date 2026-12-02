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
const GROWTH_FACTOR = 2;

export class EcsScene {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly physics: PhysicsWorld;
    private readonly group: PhysicsSystemGroup;
    private readonly spheres = new EntityQuery(this.world, [SphereCollider, LocalToWorld]);
    private readonly aabbs = new EntityQuery(this.world, [AABBCollider, LocalToWorld]);
    private readonly entities: Entity[] = [];
    private itemOfIndex = new Int32Array(0);
    private itemOfSlot = new Int32Array(0);

    public constructor(private readonly set: ColliderSet) {
        createSystems(this.world, PHYSICS_SYSTEMS);
        for (let item = 0; item < set.count; item++) this.entities.push(this.createEntityFor(item));
        this.physics = this.world.resources.getOrCreate(PhysicsWorld);
        this.group = this.world.getOrCreateSystem(PhysicsSystemGroup);
    }

    public respawn(): void {
        const set = this.set, respawned = set.respawned, em = this.world.entityManager;
        if (set.respawnedCount === 0) return;
        for (let k = 0; k < set.respawnedCount; k++) {
            const item = respawned[k];
            em.destroyEntity(this.entities[item]);
            this.entities[item] = this.createEntityFor(item);
        }
        this.itemOfSlot.fill(UNMAPPED);
    }

    public writePositions(): void {
        this.spheres.stream({write: {localToWorld: LocalToWorld}}).consumeSpans(this.writeSpan);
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

    private createEntityFor(item: number): Entity {
        const set = this.set, isSphere = set.shape[item] === SHAPE_SPHERE;
        const collider = isSphere ? new SphereCollider(set.radius[item]) : new AABBCollider(set.halfX[item], set.halfY[item], set.halfZ[item]);
        const entity = this.world.entityManager.createEntity(UNNAMED, [new LocalToWorld(), collider]);
        const index = entity & ENTITY_INDEX_MASK;
        if (index >= this.itemOfIndex.length) {
            const grown = new Int32Array(Math.max(index + 1, this.itemOfIndex.length * GROWTH_FACTOR));
            grown.set(this.itemOfIndex);
            this.itemOfIndex = grown;
        }
        this.itemOfIndex[index] = item;
        return entity;
    }

    private readonly writeSpan = (span: ColumnSpan<"localToWorld">): void => {
        const matrices = span.cols.localToWorld!, entities = span.entities, itemOfIndex = this.itemOfIndex, set = this.set;
        for (let row = span.start; row < span.end; row++) {
            const item = itemOfIndex[entities[row] & ENTITY_INDEX_MASK], o = row << MAT4_FLOATS_SHIFT;
            matrices[o + MAT4_TRANSLATION_X] = set.x[item];
            matrices[o + MAT4_TRANSLATION_Y] = set.y[item];
            matrices[o + MAT4_TRANSLATION_Z] = set.z[item];
        }
    };
}
