import {GENERATED_INDENT} from "../../generate/generatedModule";
import {SCENE_LOAD_CANCELLED_ERROR, SCENE_LOADER, WORLD_TYPE} from "../blueprintEngineNames";
import {ALWAYS_A_SIDE_EFFECT} from "../blueprintNodeDefinition";
import type {StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {EXEC_THEN, execInput, execOutput} from "../blueprintPins";

const SCENE_CATEGORY = "Scene";
const SCENE_SETTING = "scene";
const LOAD_SCENE_FUNCTION_HINT = "loadScene";

function loadSceneFunction(context: StatementContext): string {
    return context.moduleFunction(LOAD_SCENE_FUNCTION_HINT, name => {
        const world = context.type(WORLD_TYPE), loader = context.value(SCENE_LOADER), cancelled = context.value(SCENE_LOAD_CANCELLED_ERROR);
        return [
            `function ${name}(world: ${world}, path: string): void {`,
            `${GENERATED_INDENT}void world.resources.get(${loader}).load(path).catch(error => {`,
            `${GENERATED_INDENT}${GENERATED_INDENT}if (!(error instanceof ${cancelled})) console.error(\`could not load the scene \${path}\`, error);`,
            `${GENERATED_INDENT}});`,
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
