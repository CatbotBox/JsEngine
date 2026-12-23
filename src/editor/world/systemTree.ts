import {DebugWorld, SystemGroup} from "../../engine/core";
import type {System, SystemCtor, World} from "../../engine/core";
import {isRerunSystem} from "../../engine/core/debugWorld";
import type {ComponentSchemaRegistry} from "../../engine/scene";
import type {AnyCT} from "../../engine/util/tokenUtils";
import type {EditorSystemDetails, EditorSystemNode, EditorSystemQuery, EditorSystemRunState, SystemTreeResult} from "../editorProtocol";
import {componentTypeName, orderedComponentTypes} from "./entityInspection";
import type {GameplaySystemGate} from "./gameplaySystemGate";
import {describeSystems, isRunningInHierarchy} from "../../engine/core/systemIntrospection";
import type {QueryAccessRecorder, QueryDescription, SystemDescription} from "../../engine/core/systemIntrospection";

interface OptionalSystemFields {
    rerunOf?: string;
    averageMs?: number;
}

export function systemName(system: System): string {
    return system.constructor.name;
}

export function systemRunState(gate: GameplaySystemGate, description: SystemDescription): EditorSystemRunState {
    const {system, groupPath} = description;
    return {
        enabled: gate.enabledBeforeHold(system),
        running: isRunningInHierarchy(description),
        suspendedWhileEditing: gate.holds(system) || groupPath.some(group => gate.holds(group)),
    };
}

function optionalSystemFields(world: World, system: System): OptionalSystemFields {
    const fields: OptionalSystemFields = {};
    if (isRerunSystem(system)) fields.rerunOf = system.rerunOf().name;
    const averageMs = world instanceof DebugWorld ? world.systemAverageMs(system) : undefined;
    if (averageMs !== undefined) fields.averageMs = averageMs;
    return fields;
}

function ctorNames(ctors: readonly SystemCtor<System>[]): string[] {
    return ctors.map(ctor => ctor.name);
}

function systemQuery(registry: ComponentSchemaRegistry, query: QueryDescription): EditorSystemQuery {
    const names = (types: readonly AnyCT[]) => orderedComponentTypes(registry, types).map(type => componentTypeName(registry, type));
    return {
        required: names(query.required),
        excluded: names(query.excluded),
        streams: query.streams.map(stream => ({read: names(stream.read), write: names(stream.write), optional: names(stream.optional)})),
    };
}

export function systemTree(world: World, recorder: QueryAccessRecorder, gate: GameplaySystemGate): SystemTreeResult {
    const systems = describeSystems(world, recorder).map((description): EditorSystemNode => ({
        name: systemName(description.system),
        depth: description.groupPath.length,
        isGroup: description.system instanceof SystemGroup,
        ...systemRunState(gate, description),
        ...optionalSystemFields(world, description.system),
    }));
    return {systems};
}

export function systemDetails(
    world: World,
    registry: ComponentSchemaRegistry,
    recorder: QueryAccessRecorder,
    gate: GameplaySystemGate,
    name: string,
): EditorSystemDetails {
    const description = describeSystems(world, recorder).find(described => systemName(described.system) === name);
    if (description === undefined) throw new Error(`No system ${name} in this world`);
    const {system, groupPath, queries} = description;
    return {
        name,
        groupPath: groupPath.map(systemName),
        isGroup: system instanceof SystemGroup,
        updateAfter: ctorNames(system.updateAfter()),
        updateBefore: ctorNames(system.updateBefore()),
        updateLast: system.updateLast(),
        ...systemRunState(gate, description),
        ...optionalSystemFields(world, system),
        accessRecorded: queries.some(query => query.streams.length > 0),
        queries: queries.map(query => systemQuery(registry, query)),
    };
}
