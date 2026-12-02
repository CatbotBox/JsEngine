import {EntityQuery} from "../core/entityQuery";
import type {ColumnSpan} from "../core/entityQueryStream";
import type {System} from "../core/system";
import type {TokenOrCtor, TokensOfList} from "../util/tokenUtils";
import {RadixSorter} from "./bvh/radixSort";
import {ContactList, diffSortedContacts, ENTITY_HANDLE_BITS, sortContacts} from "./contactList";
import type {ReadonlyContactList} from "./contactList";
import type {OwnerSlotFilter} from "./ownerSnapshot";
import {PhysicsSystemGroup} from "./physicsSystemGroup";
import {NO_TICK, PhysicsWorld} from "./physicsWorld";
import {QueryFilter} from "./queryFilter";

const NO_VERSION = -1;
const NO_CANDIDATE_FILTER = null;
const FIRST_UPDATE_TICKS = 0;
const ENTITIES_ONLY = {};
const MISSING_PHYSICS_SYSTEMS = "ContactEvents needs PHYSICS_SYSTEMS: use a collider so the generator adds them, or call createSystems(world, PHYSICS_SYSTEMS)";

export interface ContactFilter {
    readonly others?: readonly TokenOrCtor[];
    readonly othersWithout?: readonly TokenOrCtor[];
}

type SubjectSpan = ColumnSpan<never>;
type SubjectQuery = EntityQuery<TokensOfList<any[]>, TokensOfList<any[]>>;

export class ContactEvents {
    private readonly subjects: SubjectQuery;
    private readonly otherFilter: QueryFilter;
    private readonly otherFilterOrNull: OwnerSlotFilter | null;
    private readonly found = new ContactList();
    private readonly handleSorter = new RadixSorter(ENTITY_HANDLE_BITS);
    private readonly enteredList = new ContactList();
    private readonly stayedList = new ContactList();
    private readonly exitedList = new ContactList();
    private touching = new ContactList();
    private nextTouching = new ContactList();
    private stayedOrTouching: ContactList = this.stayedList;
    private physics: PhysicsWorld | undefined;
    private hits = new Int32Array(0);
    private updatedTick = NO_TICK;
    private consumedVersion = NO_VERSION;
    private _snapshotTick = NO_TICK;
    private _ticksSinceLastUpdate = FIRST_UPDATE_TICKS;

    public constructor(private readonly system: System, subjects: readonly TokenOrCtor[] | SubjectQuery, filterOrNothing?: ContactFilter) {
        this.subjects = subjects instanceof EntityQuery ? subjects : new EntityQuery(system, subjects);
        this.otherFilter = new QueryFilter(filterOrNothing?.others, filterOrNothing?.othersWithout);
        this.otherFilterOrNull = this.otherFilter.isEmpty ? NO_CANDIDATE_FILTER : this.otherPasses;
    }

    public get entered(): ReadonlyContactList {
        return this.enteredList;
    }

    public get stayed(): ReadonlyContactList {
        return this.stayedOrTouching;
    }

    public get exited(): ReadonlyContactList {
        return this.exitedList;
    }

    public get snapshotTick(): number {
        return this._snapshotTick;
    }

    public get ticksSinceLastUpdate(): number {
        return this._ticksSinceLastUpdate;
    }

    public update(): this {
        const world = this.system.world, tick = world.time.tickCount;
        if (tick === this.updatedTick) return this;
        const group = world.tryGetSystem(PhysicsSystemGroup);
        if (group === undefined) throw new Error(MISSING_PHYSICS_SYSTEMS);
        this._ticksSinceLastUpdate = this.updatedTick === NO_TICK ? FIRST_UPDATE_TICKS : tick - this.updatedTick;
        this.updatedTick = tick;
        const physics = world.resources.tryGet(PhysicsWorld);
        if (!group.requirementsMet) this.loseEveryContact(tick, physics);
        else if (physics !== undefined && physics.latestSnapshotTick !== NO_TICK && physics.latestSnapshotVersion !== this.consumedVersion) this.readLatestSnapshot(physics);
        else this.keepTouching();
        return this;
    }

    private loseEveryContact(tick: number, physicsOrUndefined: PhysicsWorld | undefined): void {
        if (physicsOrUndefined !== undefined) this.consumedVersion = physicsOrUndefined.latestSnapshotVersion;
        this._snapshotTick = tick;
        this.nextTouching.clear();
        this.diffAgainstTouching();
    }

    private readLatestSnapshot(physics: PhysicsWorld): void {
        this.consumedVersion = physics.latestSnapshotVersion;
        this._snapshotTick = physics.latestSnapshotTick;
        this.physics = physics;
        const slotCapacity = physics.latestSnapshot.slots.capacity;
        if (this.hits.length < slotCapacity) this.hits = new Int32Array(slotCapacity);
        this.found.clear();
        this.subjects.stream(ENTITIES_ONLY).consumeSpans(this.gatherSubjectContacts);
        sortContacts(this.found, this.handleSorter, this.nextTouching);
        this.diffAgainstTouching();
    }

    private keepTouching(): void {
        this.enteredList.clear();
        this.exitedList.clear();
        this.stayedOrTouching = this.touching;
    }

    private diffAgainstTouching(): void {
        const next = this.nextTouching;
        diffSortedContacts(this.touching, next, this.enteredList, this.stayedList, this.exitedList);
        this.nextTouching = this.touching;
        this.touching = next;
        this.stayedOrTouching = this.stayedList;
    }

    private readonly gatherSubjectContacts = (span: SubjectSpan): void => {
        const physics = this.physics!, found = this.found, filter = this.otherFilterOrNull, entities = span.entities, hits = this.hits;
        for (let i = span.start; i < span.end; i++) {
            const subject = entities[i], count = physics.overlapEntityInLatestSnapshot(subject, filter, hits);
            for (let k = 0; k < count; k++) found.push(subject, physics.entityOf(hits[k]));
        }
    };

    private readonly otherPasses = (slot: number): boolean => this.otherFilter.passes(this.system.world, this.physics!.entityOf(slot));
}
