import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import {ComponentLookup} from "../core/entityArchetype";
import type {EntityArchetype} from "../core/entityArchetype";
import type {ColumnSpan} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {System} from "../core/system";
import {Parent} from "../translation/parent";
import type {AnyCT} from "../util/tokenUtils";
import {AABBCollider} from "./aabbCollider";
import {BoxCollider} from "./boxCollider";
import {ColliderOwners} from "./colliderOwners";
import {PhysicsBody} from "./physicsBody";
import {BODY_MEMBERSHIP_PRIORITY} from "./physicsPriorities";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const MAX_HIERARCHY_DEPTH = 1024;
const READ_ONLY = true;
const HIERARCHY_COLUMNS = {parent: Parent, body: PhysicsBody, trigger: Trigger};

type MembershipSpan = ColumnSpan<"collider" | "parent" | "body" | "trigger">;

function changedSince(archetypes: IterableIterator<EntityArchetype<AnyCT>>, column: AnyCT, since: number): boolean {
    for (const archetype of archetypes) {
        if (archetype.lastStructuralChangeStamp >= since) return true;
        const store = archetype.getColumn(column);
        if (store !== undefined && store.lastChangeStamp >= since) return true;
    }
    return false;
}

export class BodyMembershipSystem extends System {
    private readonly spheres = this.createEntityQuery([SphereCollider]);
    private readonly aabbs = this.createEntityQuery([AABBCollider]);
    private readonly boxes = this.createEntityQuery([BoxCollider]);
    private readonly bodies = this.createEntityQuery([PhysicsBody]);
    private readonly parented = this.createEntityQuery([Parent]);
    private readonly bodyLookup = new ComponentLookup(this, PhysicsBody);
    private readonly parentLookup = new ComponentLookup(this, Parent);
    private readonly bodyType: AnyCT = ComponentType.of(PhysicsBody);
    private readonly parentType: AnyCT = ComponentType.of(Parent);
    private readonly everyCollider: EntityStreamOptions = {};
    private readonly changedColliders: EntityStreamOptions = {structuralFilter: "additions"};
    private owners: ColliderOwners | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override priority(): number {
        return BODY_MEMBERSHIP_PRIORITY;
    }

    onUpdate(): void {
        this.owners = this.world.resources.getOrCreate(ColliderOwners);
        const options = this.hierarchyChangedSince(this.lastUpdateStamp) ? this.everyCollider : this.changedColliders;
        this.changedColliders.filterLastUpdated = this.lastUpdateStamp;
        this.spheres.stream({read: {collider: SphereCollider}, optional: HIERARCHY_COLUMNS}, options).consumeSpans(this.resolveOwners);
        this.aabbs.stream({read: {collider: AABBCollider}, optional: HIERARCHY_COLUMNS}, options).consumeSpans(this.resolveOwners);
        this.boxes.stream({read: {collider: BoxCollider}, optional: HIERARCHY_COLUMNS}, options).consumeSpans(this.resolveOwners);
    }

    private hierarchyChangedSince(since: number): boolean {
        return changedSince(this.bodies.archetypes, this.bodyType, since) || changedSince(this.parented.archetypes, this.parentType, since);
    }

    private readonly resolveOwners = (span: MembershipSpan): void => {
        const owners = this.owners!, entities = span.entities, parents = span.stores.parent;
        const ownsItself = span.stores.body !== undefined || span.stores.trigger !== undefined || parents === undefined;
        for (let i = span.start; i < span.end; i++) {
            const collider = entities[i];
            owners.setOwner(collider, ownsItself ? collider : this.ownerAbove((parents.get(i) as Parent).entity, collider));
        }
    };

    private ownerAbove(start: Entity, collider: Entity): Entity {
        let ancestor = start;
        for (let depth = 0; depth < MAX_HIERARCHY_DEPTH; depth++) {
            if (this.bodyLookup.tryGetComponent(ancestor, READ_ONLY) !== undefined) return ancestor;
            const parent = this.parentLookup.tryGetComponent(ancestor, READ_ONLY);
            if (parent === undefined) return collider;
            ancestor = parent.entity;
        }
        return collider;
    }
}
