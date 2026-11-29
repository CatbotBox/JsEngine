import {ComponentType} from "../core/componentType";
import type {Entity} from "../core/entity";
import {ComponentLookup} from "../core/entityArchetype";
import type {EntityArchetype} from "../core/entityArchetype";
import type {ColumnSpan} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {System} from "../core/system";
import {Velocity} from "../motion/velocity";
import {Parent} from "../translation/parent";
import type {AnyCT} from "../util/tokenUtils";
import {AABBCollider} from "./aabbCollider";
import {BodyMotionType} from "./bodyMotionType";
import {BoxCollider} from "./boxCollider";
import {ColliderOwners} from "./colliderOwners";
import {entityLabel} from "../core/entityLabel";
import {PhysicsBody} from "./physicsBody";
import {BODY_MEMBERSHIP_PRIORITY} from "./physicsPriorities";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {SphereCollider} from "./sphereCollider";
import {Trigger} from "./trigger";

const MAX_HIERARCHY_DEPTH = 1024;
const READ_ONLY = true;
const NO_MASS = 0;
const HIERARCHY_COLUMNS = {parent: Parent, body: PhysicsBody, trigger: Trigger};
const BODY_RULE_COLUMNS = {parent: Parent, velocity: Velocity};

type MembershipSpan = ColumnSpan<"collider" | "parent" | "body" | "trigger">;
type BodyRuleSpan = ColumnSpan<"body" | "parent" | "velocity">;

function changedSince(archetypes: IterableIterator<EntityArchetype<AnyCT>>, column: AnyCT, since: number): boolean {
    for (const archetype of archetypes) {
        if (archetype.lastStructuralChangeStamp >= since) return true;
        const store = archetype.getColumn(column);
        if (store !== undefined && store.lastChangeStamp >= since) return true;
    }
    return false;
}

function hasPositiveFiniteMass(body: PhysicsBody): boolean {
    return Number.isFinite(body.mass) && body.mass > NO_MASS;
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
    private readonly changedBodies: EntityStreamOptions = {filterBlackList: [Velocity]};
    private owners: ColliderOwners | undefined;

    override systemGroup() {
        return PhysicsSystemGroup;
    }

    override priority(): number {
        return BODY_MEMBERSHIP_PRIORITY;
    }

    onUpdate(): void {
        const since = this.lastUpdateStamp;
        const bodiesChanged = changedSince(this.bodies.archetypes, this.bodyType, since);
        if (bodiesChanged) this.checkChangedBodies(since);
        this.owners = this.world.resources.getOrCreate(ColliderOwners);
        const hierarchyChanged = bodiesChanged || changedSince(this.parented.archetypes, this.parentType, since);
        const options = hierarchyChanged ? this.everyCollider : this.changedColliders;
        this.changedColliders.filterLastUpdated = since;
        this.spheres.stream({read: {collider: SphereCollider}, optional: HIERARCHY_COLUMNS}, options).consumeSpans(this.resolveOwners);
        this.aabbs.stream({read: {collider: AABBCollider}, optional: HIERARCHY_COLUMNS}, options).consumeSpans(this.resolveOwners);
        this.boxes.stream({read: {collider: BoxCollider}, optional: HIERARCHY_COLUMNS}, options).consumeSpans(this.resolveOwners);
    }

    private checkChangedBodies(since: number): void {
        this.changedBodies.filterLastUpdated = since;
        this.bodies.stream({read: {body: PhysicsBody}, optional: BODY_RULE_COLUMNS}, this.changedBodies).consumeSpans(this.checkBodyRules);
    }

    private readonly checkBodyRules = (span: BodyRuleSpan): void => {
        const parented = span.stores.parent !== undefined, moving = span.stores.velocity !== undefined;
        const bodies = span.stores.body!, entities = span.entities;
        for (let i = span.start; i < span.end; i++) {
            const body = bodies.get(i) as PhysicsBody;
            if (body.motionType !== BodyMotionType.Dynamic) continue;
            if (parented) this.throwBodyRule(entities[i], "has a Parent: dynamic bodies must be roots; make it Kinematic or Static to keep it parented (colliders under a body stay its parts)");
            if (!moving) this.throwBodyRule(entities[i], "has no Velocity: add Velocity so physics can move it, or make it Kinematic or Static");
            if (!hasPositiveFiniteMass(body)) this.throwBodyRule(entities[i], `has mass ${body.mass}: set a positive mass, or make it Kinematic or Static`);
        }
    };

    private throwBodyRule(entity: Entity, rule: string): never {
        throw new Error(`dynamic body ${entityLabel(this.world, entity)} ${rule}`);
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
