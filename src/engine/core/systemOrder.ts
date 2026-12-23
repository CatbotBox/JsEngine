import type {System, SystemCtor} from "./system";

const FIRST_INDEX = 0;
const NO_PREDECESSORS = 0;
const CYCLE_ARROW = " -> ";
const PLACED = true;
const NOT_PLACED = false;

export interface OrderScope {
    readonly group: System;
    readonly members: readonly System[];

    systemOrUndefined(ctor: SystemCtor<System>): System | undefined;

    groupContainingOrNull(system: System): System | null;
}

interface StatedEdges {
    readonly predecessors: readonly number[][];
    readonly successors: readonly number[][];
}

function statedEdgesOf(scope: OrderScope): StatedEdges {
    const members = scope.members;
    const positions = new Map(members.map((system, index): [System, number] => [system, index]));
    const predecessors: number[][] = members.map(() => []);
    const successors: number[][] = members.map(() => []);
    const addEdge = (from: number, to: number): void => {
        successors[from].push(to);
        predecessors[to].push(from);
    };
    const updatedLast = [...members.keys()].filter(index => members[index].updateLast());
    for (let index = FIRST_INDEX; index < members.length; index++) {
        const system = members[index];
        for (const ctor of system.updateAfter()) {
            const other = memberPositionOrNull(scope, system, ctor, positions);
            if (other !== null) addEdge(other, index);
        }
        for (const ctor of system.updateBefore()) {
            const other = memberPositionOrNull(scope, system, ctor, positions);
            if (other !== null) addEdge(index, other);
        }
        if (system.updateLast()) continue;
        for (const last of updatedLast) addEdge(index, last);
    }
    return {predecessors, successors};
}

export function resolveOrder(scope: OrderScope): System[] {
    const members = scope.members;
    const count = members.length;
    const {predecessors, successors} = statedEdgesOf(scope);
    const waiting = predecessors.map(list => list.length);
    const placed = new Array<boolean>(count).fill(NOT_PLACED);
    const resolved: System[] = [];
    while (resolved.length < count) {
        let next = FIRST_INDEX;
        while (next < count && (placed[next] || waiting[next] !== NO_PREDECESSORS)) next++;
        if (next === count) throw new Error(`System order cycle in ${scope.group.constructor.name}: ${describeCycle(members, placed, predecessors)}`);
        placed[next] = PLACED;
        resolved.push(members[next]);
        for (const successor of successors[next]) waiting[successor]--;
    }
    return resolved;
}

export class StatedOrder {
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

export function throwIfOrderedFromOutside(scope: OrderScope, systemInstance: System, worldSystems: Iterable<System>): void {
    for (const other of worldSystems) {
        if (scope.members.includes(other) || !namesSystem(scope, other, systemInstance)) continue;
        const otherGroup = scope.groupContainingOrNull(other);
        if (otherGroup !== null) throw crossGroupEdgeError(other, otherGroup, systemInstance, scope.group);
    }
}

function memberPositionOrNull(scope: OrderScope, system: System, ctor: SystemCtor<System>, positions: ReadonlyMap<System, number>): number | null {
    const other = scope.systemOrUndefined(ctor);
    if (other === undefined) return null;
    const position = positions.get(other);
    if (position !== undefined) return position;
    const otherGroup = scope.groupContainingOrNull(other);
    if (otherGroup !== null) throw crossGroupEdgeError(system, scope.group, other, otherGroup);
    return null;
}

function namesSystem(scope: OrderScope, system: System, target: System): boolean {
    for (const ctor of system.updateAfter()) if (scope.systemOrUndefined(ctor) === target) return true;
    for (const ctor of system.updateBefore()) if (scope.systemOrUndefined(ctor) === target) return true;
    return false;
}

function describeCycle(members: readonly System[], placed: readonly boolean[], predecessors: readonly number[][]): string {
    const path: number[] = [];
    let current = placed.indexOf(NOT_PLACED);
    while (!path.includes(current)) {
        path.push(current);
        current = predecessors[current].find(predecessor => !placed[predecessor])!;
    }
    const reversed = path.slice(path.indexOf(current)).reverse();
    const start = reversed.indexOf(Math.min(...reversed));
    const cycle = [...reversed.slice(start), ...reversed.slice(FIRST_INDEX, start)];
    cycle.push(cycle[FIRST_INDEX]);
    return cycle.map(index => members[index].constructor.name).join(CYCLE_ARROW);
}

function crossGroupEdgeError(system: System, group: System, other: System, otherGroup: System): Error {
    return new Error(`${system.constructor.name} in ${group.constructor.name} is ordered against ${other.constructor.name} in ${otherGroup.constructor.name}; update order edges must stay within one group`);
}
