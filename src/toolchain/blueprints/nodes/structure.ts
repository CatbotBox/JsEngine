import {PREFAB_ASSET_TYPE_NAME} from "../../../engine/scene/fieldSchema";
import {LOCAL_POSITION, NULL_ENTITY, PARENT, PREFAB_SPAWNER, REQUIRE_PREFAB, SPAWN_GHOST_OWNED_LIKE, VEC} from "../blueprintEngineNames";
import {propertyAccess} from "../blueprintNames";
import {atomic, compound, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {GhostSpawn, StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput, EXEC_THEN, execInput, execOutput, optionalInput, PENDING_ENTITY} from "../blueprintPins";
import type {BlueprintPin} from "../blueprintPins";

const STRUCTURE_CATEGORY = "Structure";
const ENTITY_PIN = "entity";
const PARENT_PIN = "parent";
const PREFAB_PIN = "prefab";
const POSITION_PIN = "position";
const SPAWNED_PIN = "spawned";
const SPAWNED_HINT = "spawned";
const ADDED_HINT = "added";
const COMPONENT_SETTING = "component";
const COMPONENT_SETTINGS: readonly string[] = [COMPONENT_SETTING];
const ENABLED_HINT = "ENABLED";
const DISABLED_HINT = "DISABLED";
const ENABLED_VALUE = "true";
const DISABLED_VALUE = "false";
const GHOST_SPAWN: GhostSpawn = {prefabPin: PREFAB_PIN};

function entityWritePins(...inputs: readonly BlueprintPin[]): readonly BlueprintPin[] {
    return [execInput(), dataInput(ENTITY_PIN, PENDING_ENTITY), ...inputs, execOutput()];
}

function emitCommand(context: StatementContext, command: (entity: string) => string): void {
    context.line(`${context.commandBuffer()}.${command(context.input(ENTITY_PIN).text)};`);
    context.exec(EXEC_THEN);
}

function commandNode(type: string, title: string, command: (context: StatementContext, entity: string) => string): StatementNodeDefinition {
    return {
        type,
        title,
        category: STRUCTURE_CATEGORY,
        kind: "statement",
        settings: NO_SETTINGS,
        pins: () => entityWritePins(),
        emit: context => emitCommand(context, entity => command(context, entity)),
    };
}

function componentNode(type: string, title: string, command: (entity: string, componentClass: string) => string): StatementNodeDefinition {
    return {
        type,
        title,
        category: STRUCTURE_CATEGORY,
        kind: "statement",
        settings: COMPONENT_SETTINGS,
        pins: setup => setup.component(COMPONENT_SETTING) === undefined ? undefined : entityWritePins(),
        emit: context => emitCommand(context, entity => command(entity, context.componentClass(context.settings.component(COMPONENT_SETTING)))),
    };
}

function emitAddComponent(context: StatementContext): void {
    const created = context.settings.createdComponent(COMPONENT_SETTING);
    const construction = `new ${context.componentClass(created.owner)}()`;
    const isOwnComponent = created.owner.source === undefined;
    const copied = isOwnComponent ? context.ownAssetFields().map(field => ({key: field.key, source: field})) : [];
    const defaults = [...created.defaults, ...copied];
    if (defaults.length === 0) {
        emitCommand(context, entity => `addComponent(${entity}, ${construction})`);
        return;
    }
    const added = context.local(ADDED_HINT);
    context.line(`const ${added} = ${construction};`);
    for (const fieldDefault of defaults) context.line(`${propertyAccess(added, fieldDefault.key)} = ${context.readField(fieldDefault.source).text};`);
    emitCommand(context, entity => `addComponent(${entity}, ${added})`);
}

function requiredPrefab(context: StatementContext): string {
    const label = JSON.stringify(`${context.nodeId}.${PREFAB_PIN}`), file = JSON.stringify(context.sourcePath);
    return `${context.value(REQUIRE_PREFAB)}(${context.input(PREFAB_PIN).text}, ${label}, ${file})`;
}

function positionLine(context: StatementContext, spawned: string): string {
    return `${context.value(VEC)}.copy(${spawned}.rootComponent(${context.value(LOCAL_POSITION)}).xyz, ${context.input(POSITION_PIN).text});`;
}

function emitGhostSpawn(context: StatementContext): void {
    const spawned = context.local(SPAWNED_HINT);
    context.line(`const ${spawned} = ${context.value(SPAWN_GHOST_OWNED_LIKE)}(${context.world}, ${context.commandBuffer()}, ${requiredPrefab(context)}, ${context.selfEntity()});`);
    if (context.isGiven(POSITION_PIN)) context.line(`if (${spawned} !== undefined) ${positionLine(context, spawned)}`);
    context.give(SPAWNED_PIN, compound(`${spawned}?.root ?? ${context.value(NULL_ENTITY)}`));
    context.exec(EXEC_THEN);
}

function emitSpawn(context: StatementContext): void {
    if (context.predicted) {
        emitGhostSpawn(context);
        return;
    }
    const prefab = requiredPrefab(context);
    const spawn = `${context.world}.resources.get(${context.value(PREFAB_SPAWNER)}).spawn(${context.commandBuffer()}, ${prefab})`;
    const positioned = context.isGiven(POSITION_PIN);
    if (!positioned && !context.isRead(SPAWNED_PIN)) {
        context.line(`${spawn};`);
        context.exec(EXEC_THEN);
        return;
    }
    const spawned = context.local(SPAWNED_HINT);
    context.line(`const ${spawned} = ${spawn};`);
    if (positioned) context.line(positionLine(context, spawned));
    context.give(SPAWNED_PIN, atomic(`${spawned}.root`));
    context.exec(EXEC_THEN);
}

export const SPAWN_PREFAB_NODE: StatementNodeDefinition = {
    type: "structure.spawnPrefab",
    title: "Spawn Prefab",
    category: STRUCTURE_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    ghostSpawn: GHOST_SPAWN,
    pins: () => [execInput(), dataInput(PREFAB_PIN, PREFAB_ASSET_TYPE_NAME), optionalInput(POSITION_PIN, "vec3"), execOutput(), dataOutput(SPAWNED_PIN, PENDING_ENTITY)],
    emit: emitSpawn,
};

export const DESTROY_NODE = commandNode("structure.destroy", "Destroy Entity", (_, entity) => `destroyEntity(${entity})`);
export const ENABLE_NODE = commandNode("structure.enable", "Enable Entity", (context, entity) => `setEnabledState(${entity}, ${context.constant(ENABLED_HINT, ENABLED_VALUE)})`);
export const DISABLE_NODE = commandNode("structure.disable", "Disable Entity", (context, entity) => `setEnabledState(${entity}, ${context.constant(DISABLED_HINT, DISABLED_VALUE)})`);
export const ADD_COMPONENT_NODE: StatementNodeDefinition = {
    type: "structure.addComponent",
    title: "Add Component",
    category: STRUCTURE_CATEGORY,
    kind: "statement",
    settings: COMPONENT_SETTINGS,
    pins: setup => setup.createdComponent(COMPONENT_SETTING) === undefined ? undefined : entityWritePins(),
    emit: emitAddComponent,
};
export const REMOVE_COMPONENT_NODE = componentNode("structure.removeComponent", "Remove Component", (entity, componentClass) => `removeComponent(${entity}, ${componentClass})`);

export const SET_PARENT_NODE: StatementNodeDefinition = {
    type: "structure.setParent",
    title: "Set Parent",
    category: STRUCTURE_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    pins: () => entityWritePins(dataInput(PARENT_PIN, PENDING_ENTITY)),
    emit: context => emitCommand(context, entity => `setComponent(${entity}, new ${context.value(PARENT)}(${context.input(PARENT_PIN).text}))`),
};

export const STRUCTURE_NODES: readonly StatementNodeDefinition[] = [
    SPAWN_PREFAB_NODE,
    DESTROY_NODE,
    ADD_COMPONENT_NODE,
    REMOVE_COMPONENT_NODE,
    ENABLE_NODE,
    DISABLE_NODE,
    SET_PARENT_NODE,
];
