import type {AnyCT} from "../util/tokenUtils";
import type {EntityQuery} from "./entityQuery";
import type {Resource, ResourceCtor} from "./resource";
import type {System} from "./system";
import {SystemGroup} from "./systemGroup";
import type {QueryAccessRecorder} from "./systemIntrospection";
import {resolveOrder, statedEdgesOf} from "./systemOrder";
import type {OrderScope} from "./systemOrder";
import type {World} from "./world";

export interface SharedUse {
    readonly firstWrites: boolean;
    readonly secondWrites: boolean;
}

export interface SharedComponent extends SharedUse {
    readonly type: AnyCT;
}

export interface SharedResource extends SharedUse {
    readonly type: ResourceCtor<Resource>;
}

export interface UnorderedSystems {
    readonly group: SystemGroup;
    readonly first: System;
    readonly second: System;
    readonly shared: readonly SharedComponent[];
    readonly sharedResources: readonly SharedResource[];
}

class StatedOrder {
    private readonly followers = new Map<System, ReadonlySet<System>>();

    public constructor(scope: OrderScope) {
        const {successors} = statedEdgesOf(scope), members = scope.members;
        for (const system of resolveOrder(scope).reverse()) {
            const after = new Set<System>();
            for (const index of successors[members.indexOf(system)]) {
                after.add(members[index]);
                for (const follower of this.followers.get(members[index])!) after.add(follower);
            }
            this.followers.set(system, after);
        }
    }

    public puts(first: System, second: System): boolean {
        return this.followers.get(first)?.has(second) === true;
    }
}

interface Access {
    readonly type: AnyCT;
    readonly writes: boolean;
    readonly query: EntityQuery;
}

const WRITES = true;
const READS = false;

interface ResourceUse {
    readonly type: ResourceCtor<Resource>;
    readonly writes: boolean;
}

type AccessesBySystem = ReadonlyMap<System, readonly Access[]>;

const NO_ACCESSES: readonly Access[] = [];
const NO_RESOURCES: readonly ResourceCtor<Resource>[] = [];

function accessesByRunningSystem(world: World, recorder: QueryAccessRecorder): AccessesBySystem {
    const byRunner = new Map<System, Access[]>();
    for (const owner of world.systems()) {
        for (const query of owner.ownedQueries) {
            for (const stream of recorder.streamsOf(query)) {
                const runner = recorder.runnerOrUndefined(stream);
                if (runner === undefined) continue;
                const accesses = byRunner.get(runner) ?? [];
                byRunner.set(runner, accesses);
                for (const type of [...stream.read, ...stream.optional]) accesses.push({type, writes: READS, query});
                for (const type of stream.write) accesses.push({type, writes: WRITES, query});
            }
        }
    }
    return byRunner;
}

function accessesOf(system: System, bySystem: AccessesBySystem): readonly Access[] {
    const own = bySystem.get(system) ?? NO_ACCESSES;
    return system instanceof SystemGroup ? [...own, ...system.systems.flatMap(child => accessesOf(child, bySystem))] : own;
}

function resourceUsesOf(system: System, bySystem: AccessesBySystem): readonly ResourceUse[] {
    const {reads = NO_RESOURCES, writes = NO_RESOURCES} = system.declaredResources ?? {};
    const isSeenRunning = system.ownedQueries.length === 0 || bySystem.has(system);
    const own = isSeenRunning ? [...reads.map(type => ({type, writes: READS})), ...writes.map(type => ({type, writes: WRITES}))] : [];
    return system instanceof SystemGroup ? [...own, ...system.systems.flatMap(child => resourceUsesOf(child, bySystem))] : own;
}

function meetOnAnEntityWith(type: AnyCT, a: EntityQuery, b: EntityQuery, recorder: QueryAccessRecorder): boolean {
    for (const archetype of a.archetypes) if (recorder.hasSeenEntitiesIn(archetype) && archetype.getColumn(type) !== undefined && b.matches(archetype)) return true;
    return false;
}

function withUse(known: SharedUse | undefined, firstWrites: boolean, secondWrites: boolean): SharedUse {
    return {firstWrites: firstWrites || known?.firstWrites === true, secondWrites: secondWrites || known?.secondWrites === true};
}

function sharedComponents(first: readonly Access[], second: readonly Access[], recorder: QueryAccessRecorder): SharedComponent[] {
    const shared = new Map<AnyCT, SharedComponent>();
    for (const a of first) {
        for (const b of second) {
            if (a.type !== b.type || !(a.writes || b.writes) || !meetOnAnEntityWith(a.type, a.query, b.query, recorder)) continue;
            shared.set(a.type, {type: a.type, ...withUse(shared.get(a.type), a.writes, b.writes)});
        }
    }
    return [...shared.values()];
}

function sharedResourcesOf(first: readonly ResourceUse[], second: readonly ResourceUse[]): SharedResource[] {
    const shared = new Map<ResourceCtor<Resource>, SharedResource>();
    for (const a of first) {
        for (const b of second) {
            if (a.type === b.type && (a.writes || b.writes)) shared.set(a.type, {type: a.type, ...withUse(shared.get(a.type), a.writes, b.writes)});
        }
    }
    return [...shared.values()];
}

function unorderedMembersOf(group: SystemGroup, bySystem: AccessesBySystem, recorder: QueryAccessRecorder): UnorderedSystems[] {
    const systems = group.systems, order = new StatedOrder(group.orderScope), accesses = systems.map(system => accessesOf(system, bySystem)), resources = systems.map(system => resourceUsesOf(system, bySystem)), found: UnorderedSystems[] = [];
    systems.forEach((first, at) => {
        for (let later = at + 1; later < systems.length; later++) {
            const second = systems[later];
            if (order.puts(first, second)) continue;
            const shared = sharedComponents(accesses[at], accesses[later], recorder), sharedResources = sharedResourcesOf(resources[at], resources[later]);
            if (shared.length > 0 || sharedResources.length > 0) found.push({group, first, second, shared, sharedResources});
        }
    });
    return [...found, ...systems.filter(system => system instanceof SystemGroup).flatMap(inner => unorderedMembersOf(inner as SystemGroup, bySystem, recorder))];
}

export function unorderedSystems(world: World, recorder: QueryAccessRecorder): UnorderedSystems[] {
    const root = world.rootSystemGroup;
    return root === undefined ? [] : unorderedMembersOf(root, accessesByRunningSystem(world, recorder), recorder);
}

export function systemsNotSeenRunning(world: World, recorder: QueryAccessRecorder): System[] {
    const seen = accessesByRunningSystem(world, recorder);
    return [...world.systems()].filter(system => system.ownedQueries.length > 0 && !seen.has(system));
}

export function systemsWithUndeclaredResources(world: World): System[] {
    return [...world.systems()].filter(system => {
        const declared = system.declaredResources;
        return !(system instanceof SystemGroup) && (declared === undefined || declared.isPartial === true);
    });
}
