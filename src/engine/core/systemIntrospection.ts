import type {AnyCT, CompMap, TokenOrCtor} from "../util/tokenUtils";
import {ComponentType} from "./componentType";
import type {EntityArchetype} from "./entityArchetype";
import {observeQueryStreams, queryStreamObserver} from "./entityQuery";
import type {EntityQuery, QueryStreamSpec} from "./entityQuery";
import type {System} from "./system";
import {SystemGroup} from "./systemGroup";
import type {World} from "./world";

export interface StreamAccess {
    readonly read: readonly AnyCT[];
    readonly write: readonly AnyCT[];
    readonly optional: readonly AnyCT[];
}

export interface QueryDescription {
    readonly query: EntityQuery;
    readonly required: readonly AnyCT[];
    readonly excluded: readonly AnyCT[];
    readonly streams: readonly StreamAccess[];
}

export interface SystemDescription {
    readonly system: System;
    readonly groupPath: readonly SystemGroup[];
    readonly queries: readonly QueryDescription[];
}

const NO_STREAMS: readonly StreamAccess[] = [];
const NOTHING_RECORDED = 0;
const NO_ENTITIES = 0;
const ROLE_SEPARATOR = "|";
const ID_SEPARATOR = ",";

function tokenOf(value: TokenOrCtor): AnyCT {
    return value instanceof ComponentType ? value : ComponentType.of(value);
}

function tokensOf(map: CompMap | undefined): AnyCT[] {
    return map === undefined ? [] : Object.values(map).map(tokenOf);
}

function idsOf(map: CompMap | undefined): string {
    if (map === undefined) return "";
    let ids = "";
    for (const key in map) ids += tokenOf(map[key]).id + ID_SEPARATOR;
    return ids;
}

function accessKeyOf(spec: QueryStreamSpec): string {
    return idsOf(spec.read) + ROLE_SEPARATOR + idsOf(spec.write) + ROLE_SEPARATOR + idsOf(spec.optional);
}

function updatingSystemIn(group: SystemGroup | undefined): System | undefined {
    const updating = group?.systems.find(system => system.updating);
    return updating instanceof SystemGroup ? updatingSystemIn(updating) ?? updating : updating;
}

export class QueryAccessRecorder {
    private readonly streams = new WeakMap<EntityQuery, Map<string, StreamAccess>>();
    private readonly runners = new WeakMap<StreamAccess, System>();
    private readonly archetypesStreamedWithEntities = new WeakSet<EntityArchetype<AnyCT>>();
    private recorded = NOTHING_RECORDED;
    private readonly observe = (query: EntityQuery, spec: QueryStreamSpec): void => this.record(query, spec);

    public constructor(private readonly world: World) {
    }

    public get recordedObservations(): number {
        return this.recorded;
    }

    public attach(): void {
        observeQueryStreams(this.observe);
    }

    public detach(): void {
        if (queryStreamObserver() === this.observe) observeQueryStreams(undefined);
    }

    public record(query: EntityQuery, spec: QueryStreamSpec): void {
        if (query.source.world !== this.world) return;
        this.recordArchetypesWithEntities(query);
        let byKey = this.streams.get(query);
        if (byKey === undefined) this.streams.set(query, byKey = new Map());
        const key = accessKeyOf(spec);
        if (byKey.has(key)) return;
        const access = {read: tokensOf(spec.read), write: tokensOf(spec.write), optional: tokensOf(spec.optional)};
        byKey.set(key, access);
        this.recorded++;
        const runner = updatingSystemIn(this.world.rootSystemGroup);
        if (runner !== undefined) this.runners.set(access, runner);
    }

    private recordArchetypesWithEntities(query: EntityQuery): void {
        for (const archetype of query.archetypes) {
            if (archetype.entityCountIncludingDisabled === NO_ENTITIES || this.archetypesStreamedWithEntities.has(archetype)) continue;
            this.archetypesStreamedWithEntities.add(archetype);
            this.recorded++;
        }
    }

    public hasSeenEntitiesIn(archetype: EntityArchetype<AnyCT>): boolean {
        return this.archetypesStreamedWithEntities.has(archetype);
    }

    public runnerOrUndefined(stream: StreamAccess): System | undefined {
        return this.runners.get(stream);
    }

    public streamsOf(query: EntityQuery): readonly StreamAccess[] {
        const byKey = this.streams.get(query);
        return byKey === undefined ? NO_STREAMS : [...byKey.values()];
    }
}

export function describeQuery(query: EntityQuery, recorder: QueryAccessRecorder): QueryDescription {
    return {query, required: query.includedTypes, excluded: query.excludedTypes, streams: recorder.streamsOf(query)};
}

export function describeSystems(world: World, recorder: QueryAccessRecorder): SystemDescription[] {
    const described: SystemDescription[] = [];
    const visit = (group: SystemGroup, groupPath: readonly SystemGroup[]): void => {
        for (const system of group.systems) {
            described.push({system, groupPath, queries: system.ownedQueries.map(query => describeQuery(query, recorder))});
            if (system instanceof SystemGroup) visit(system, [...groupPath, system]);
        }
    };
    const root = world.rootSystemGroup;
    if (root !== undefined) visit(root, []);
    return described;
}

export function queryMatches(query: QueryDescription, archetype: EntityArchetype<AnyCT>): boolean {
    return query.query.matches(archetype);
}

export function streamReaches(stream: StreamAccess, archetype: EntityArchetype<AnyCT>): boolean {
    const has = (type: AnyCT) => archetype.getColumn(type) !== undefined;
    return stream.read.every(has) && stream.write.every(has);
}

export function isRunningInHierarchy(description: SystemDescription): boolean {
    const runs = (system: System) => system.enabled && system.requirementsMet;
    return runs(description.system) && description.groupPath.every(runs);
}
