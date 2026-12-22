import {GENERATED_INDENT} from "../../generate/generatedModule";
import {COMMAND_BUFFER_OF, START_SCENE_LOAD, WORLD_TASK_ENTITY_OF, WORLD_TYPE} from "../blueprintEngineNames";
import {ALWAYS_A_SIDE_EFFECT} from "../blueprintNodeDefinition";
import type {StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {EXEC_THEN, execInput, execOutput} from "../blueprintPins";

const SCENE_CATEGORY = "Scene";
const SCENE_SETTING = "scene";
const LOAD_SCENE_FUNCTION_HINT = "loadScene";

function loadSceneFunction(context: StatementContext): string {
    return context.moduleFunction(LOAD_SCENE_FUNCTION_HINT, name => {
        const world = context.type(WORLD_TYPE), start = context.value(START_SCENE_LOAD), commands = context.value(COMMAND_BUFFER_OF), owner = context.value(WORLD_TASK_ENTITY_OF);
        return [
            `function ${name}(world: ${world}, path: string): void {`,
            `${GENERATED_INDENT}${start}(world, ${commands}(world), ${owner}(world), path);`,
            "}",
        ];
    });
}

export const LOAD_SCENE_NODE: StatementNodeDefinition = {
    type: "scene.load",
    title: "Load Scene",
    category: SCENE_CATEGORY,
    kind: "statement",
    settings: [SCENE_SETTING],
    sideEffect: ALWAYS_A_SIDE_EFFECT,
    pins: setup => setup.scene(SCENE_SETTING) === undefined ? undefined : [execInput(), execOutput()],
    emit: context => {
        context.line(`${loadSceneFunction(context)}(${context.world}, ${JSON.stringify(context.settings.scene(SCENE_SETTING))});`);
        context.exec(EXEC_THEN);
    },
};

export const SCENE_NODES: readonly StatementNodeDefinition[] = [LOAD_SCENE_NODE];
