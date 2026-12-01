import type {Entity, System, World} from "../../engine/core";
import type {EntityArchetype} from "../../engine/core/entityArchetype";
import {getOwner} from "../../engine/core/ownership";
import type {ComponentSchemaRegistry} from "../../engine/scene";
import type {AnyCT} from "../../engine/util/tokenUtils";
import type {EditorComponentAccess, EditorEntitySystem, EntitySystemsResult} from "../editorProtocol";
import {componentTypeName, orderedComponentTypes, requireSceneEntity} from "./entityInspection";
import type {GameplaySystemGate} from "./gameplaySystemGate";
import {describeSystems, isRunningInHierarchy, queryMatches, streamReaches} from "./systemIntrospection";
import type {QueryAccessRecorder, QueryDescription, SystemDescription} from "./systemIntrospection";

const ACCESS_STRENGTH: Readonly<Record<EditorComponentAccess, number>> = {required: 0, optional: 1, read: 2, write: 3};

function strongerAccess(current: EditorComponentAccess | undefined, next: EditorComponentAccess): EditorComponentAccess {
    return current === undefined || ACCESS_STRENGTH[next] > ACCESS_STRENGTH[current] ? next : current;
}

function accessByType(queries: readonly QueryDescription[], archetype: EntityArchetype<AnyCT>): Map<AnyCT, EditorComponentAccess> {
    const access = new Map<AnyCT, EditorComponentAccess>();
    const note = (type: AnyCT, role: EditorComponentAccess) => {
        if (archetype.getColumn(type) !== undefined) access.set(type, strongerAccess(access.get(type), role));
    };
    for (const query of queries) {
        for (const type of query.required) note(type, "required");
        for (const stream of query.streams) {
            if (!streamReaches(stream, archetype)) continue;
            for (const type of stream.read) note(type, "read");
            for (const type of stream.write) note(type, "write");
            for (const type of stream.optional) note(type, "optional");
        }
    }
    return access;
}

function systemName(system: System): string {
    return system.constructor.name;
}

function entitySystem(
    registry: ComponentSchemaRegistry,
    gate: GameplaySystemGate,
    description: SystemDescription,
    matching: readonly QueryDescription[],
    archetype: EntityArchetype<AnyCT>,
): EditorEntitySystem {
    const {system, groupPath} = description;
    const access = accessByType(matching, archetype);
    return {
        name: systemName(system),
        groupPath: groupPath.map(systemName),
        enabled: gate.enabledBeforeHold(system),
        running: isRunningInHierarchy(description),
        suspendedWhileEditing: gate.holds(system) || groupPath.some(group => gate.holds(group)),
        accessRecorded: matching.some(query => query.streams.length > 0),
        components: orderedComponentTypes(registry, [...access.keys()])
            .map(type => ({typeName: componentTypeName(registry, type), access: access.get(type)!})),
    };
}

export function entitySystems(
    world: World,
    registry: ComponentSchemaRegistry,
    recorder: QueryAccessRecorder,
    gate: GameplaySystemGate,
    entity: Entity,
): EntitySystemsResult {
    requireSceneEntity(world, entity);
    const archetype = getOwner(world, entity)!;
    const systems: EditorEntitySystem[] = [];
    for (const description of describeSystems(world, recorder)) {
        const matching = description.queries.filter(query => queryMatches(query, archetype));
        if (matching.length > 0) systems.push(entitySystem(registry, gate, description, matching, archetype));
    }
    return {systems};
}
