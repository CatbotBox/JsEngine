import type {AnyCT} from "../util/tokenUtils";
import type {EntityQuery} from "./entityQuery";
import type {System} from "./system";
import {SystemGroup} from "./systemGroup";
import type {QueryAccessRecorder} from "./systemIntrospection";
import {resolveOrder, statedEdgesOf} from "./systemOrder";
import type {OrderScope} from "./systemOrder";
import type {World} from "./world";

export interface SharedComponent {
    readonly type: AnyCT;
    readonly firstWrites: boolean;
    readonly secondWrites: boolean;
}

export interface UnorderedSystems {
    readonly group: SystemGroup;
    readonly first: System;
    readonly second: System;
    readonly shared: readonly SharedComponent[];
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

type AccessesBySystem = ReadonlyMap<System, readonly Access[]>;

const NO_ACCESSES: readonly Access[] = [];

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

function meetOnAnEntityWith(type: AnyCT, a: EntityQuery, b: EntityQuery): boolean {
    for (const archetype of a.archetypes) if (archetype.getColumn(type) !== undefined && b.matches(archetype)) return true;
    return false;
}

function sharedComponents(first: readonly Access[], second: readonly Access[]): SharedComponent[] {
    const shared = new Map<AnyCT, SharedComponent>();
    for (const a of first) {
        for (const b of second) {
            if (a.type !== b.type || !(a.writes || b.writes) || !meetOnAnEntityWith(a.type, a.query, b.query)) continue;
            const known = shared.get(a.type);
            shared.set(a.type, {type: a.type, firstWrites: a.writes || known?.firstWrites === true, secondWrites: b.writes || known?.secondWrites === true});
        }
    }
    return [...shared.values()];
}

function unorderedMembersOf(group: SystemGroup, bySystem: AccessesBySystem): UnorderedSystems[] {
    const systems = group.systems, order = new StatedOrder(group.orderScope), accesses = systems.map(system => accessesOf(system, bySystem)), found: UnorderedSystems[] = [];
    systems.forEach((first, at) => {
        for (let later = at + 1; later < systems.length; later++) {
            const second = systems[later];
            if (order.puts(first, second)) continue;
            const shared = sharedComponents(accesses[at], accesses[later]);
            if (shared.length > 0) found.push({group, first, second, shared});
        }
    });
    return [...found, ...systems.filter(system => system instanceof SystemGroup).flatMap(inner => unorderedMembersOf(inner as SystemGroup, bySystem))];
}

export function unorderedSystems(world: World, recorder: QueryAccessRecorder): UnorderedSystems[] {
    const root = world.rootSystemGroup;
    return root === undefined ? [] : unorderedMembersOf(root, accessesByRunningSystem(world, recorder));
}

export function systemsNotSeenRunning(world: World, recorder: QueryAccessRecorder): System[] {
    const seen = accessesByRunningSystem(world, recorder);
    return [...world.systems()].filter(system => system.ownedQueries.length > 0 && !seen.has(system));
}
