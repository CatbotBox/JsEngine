import {PREFAB_ASSET_TYPE_NAME} from "../../../engine/scene/fieldSchema";
import {LOCAL_POSITION, PARENT, PREFAB_SPAWNER, REQUIRE_PREFAB, VEC} from "../blueprintEngineNames";
import {atomic, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput, EXEC_THEN, execInput, execOutput, optionalInput, PENDING_ENTITY} from "../blueprintPins";
import type {BlueprintPin} from "../blueprintPins";

const STRUCTURE_CATEGORY = "Structure";
const ENTITY_PIN = "entity";
const PARENT_PIN = "parent";
const PREFAB_PIN = "prefab";
const POSITION_PIN = "position";
const SPAWNED_PIN = "spawned";
const SPAWNED_HINT = "spawned";
const COMPONENT_SETTING = "component";
const COMPONENT_SETTINGS: readonly string[] = [COMPONENT_SETTING];
const ENABLED_HINT = "ENABLED";
const DISABLED_HINT = "DISABLED";
const ENABLED_VALUE = "true";
const DISABLED_VALUE = "false";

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

function emitSpawn(context: StatementContext): void {
    const label = JSON.stringify(`${context.nodeId}.${PREFAB_PIN}`), file = JSON.stringify(context.sourcePath);
    const prefab = `${context.value(REQUIRE_PREFAB)}(${context.input(PREFAB_PIN).text}, ${label}, ${file})`;
    const spawn = `${context.world}.resources.get(${context.value(PREFAB_SPAWNER)}).spawn(${context.commandBuffer()}, ${prefab})`;
    const positioned = context.isGiven(POSITION_PIN);
    if (!positioned && !context.isRead(SPAWNED_PIN)) {
        context.line(`${spawn};`);
        context.exec(EXEC_THEN);
        return;
    }
    const spawned = context.local(SPAWNED_HINT);
    context.line(`const ${spawned} = ${spawn};`);
    if (positioned) context.line(`${context.value(VEC)}.copy(${spawned}.rootComponent(${context.value(LOCAL_POSITION)}).xyz, ${context.input(POSITION_PIN).text});`);
    context.give(SPAWNED_PIN, atomic(`${spawned}.root`));
    context.exec(EXEC_THEN);
}

export const SPAWN_PREFAB_NODE: StatementNodeDefinition = {
    type: "structure.spawnPrefab",
    title: "Spawn Prefab",
    category: STRUCTURE_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    pins: () => [execInput(), dataInput(PREFAB_PIN, PREFAB_ASSET_TYPE_NAME), optionalInput(POSITION_PIN, "vec3"), execOutput(), dataOutput(SPAWNED_PIN, PENDING_ENTITY)],
    emit: emitSpawn,
};

export const DESTROY_NODE = commandNode("structure.destroy", "Destroy Entity", (_, entity) => `destroyEntity(${entity})`);
export const ENABLE_NODE = commandNode("structure.enable", "Enable Entity", (context, entity) => `setEnabledState(${entity}, ${context.constant(ENABLED_HINT, ENABLED_VALUE)})`);
export const DISABLE_NODE = commandNode("structure.disable", "Disable Entity", (context, entity) => `setEnabledState(${entity}, ${context.constant(DISABLED_HINT, DISABLED_VALUE)})`);
export const ADD_COMPONENT_NODE = componentNode("structure.addComponent", "Add Component", (entity, componentClass) => `addComponent(${entity}, new ${componentClass}())`);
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
