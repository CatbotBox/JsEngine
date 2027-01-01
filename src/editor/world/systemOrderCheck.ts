import type {System, World} from "../../engine/core";
import type {QueryAccessRecorder} from "../../engine/core/systemIntrospection";
import {systemsNotSeenRunning, unorderedSystems} from "../../engine/core/unorderedSystems";
import type {SharedComponent, SharedResource, SharedUse} from "../../engine/core/unorderedSystems";

export interface UnorderedPeer {
    readonly system: System;
    readonly runsFirst: boolean;
    readonly shared: readonly SharedComponent[];
    readonly sharedResources: readonly SharedResource[];
}

export interface CheckedSystemOrder {
    readonly notSeenRunning: ReadonlySet<System>;

    peersOf(system: System): readonly UnorderedPeer[];
}

interface CheckedState {
    readonly systems: readonly System[];
    readonly accesses: number;
    readonly archetypes: number;
}

const NO_PEERS: readonly UnorderedPeer[] = [];
const RUNS_FIRST = true;
const RUNS_SECOND = false;

function fromTheOtherSide<Shared extends SharedUse>(shared: Shared): Shared {
    return {...shared, firstWrites: shared.secondWrites, secondWrites: shared.firstWrites};
}

function checkedOrderOf(world: World, recorder: QueryAccessRecorder): CheckedSystemOrder {
    const peers = new Map<System, UnorderedPeer[]>();
    const add = (system: System, peer: UnorderedPeer): void => {
        const known = peers.get(system);
        if (known === undefined) peers.set(system, [peer]);
        else known.push(peer);
    };
    for (const {first, second, shared, sharedResources} of unorderedSystems(world, recorder)) {
        add(first, {system: second, runsFirst: RUNS_SECOND, shared, sharedResources});
        add(second, {system: first, runsFirst: RUNS_FIRST, shared: shared.map(fromTheOtherSide), sharedResources: sharedResources.map(fromTheOtherSide)});
    }
    return {notSeenRunning: new Set(systemsNotSeenRunning(world, recorder)), peersOf: system => peers.get(system) ?? NO_PEERS};
}

function sameState(a: CheckedState, b: CheckedState): boolean {
    return a.accesses === b.accesses && a.archetypes === b.archetypes && a.systems.length === b.systems.length && a.systems.every((system, index) => system === b.systems[index]);
}

export class SystemOrderCheck {
    private state: CheckedState | undefined;
    private checked: CheckedSystemOrder | undefined;

    public constructor(private readonly world: World, private readonly recorder: QueryAccessRecorder) {
    }

    public orderOf(systems: readonly System[]): CheckedSystemOrder {
        const state: CheckedState = {systems, accesses: this.recorder.recordedAccesses, archetypes: this.world.archetypes.loadedArchetypes};
        if (this.checked !== undefined && this.state !== undefined && sameState(this.state, state)) return this.checked;
        this.state = state;
        this.checked = checkedOrderOf(this.world, this.recorder);
        return this.checked;
    }
}
