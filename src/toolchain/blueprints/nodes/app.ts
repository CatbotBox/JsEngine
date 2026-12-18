import {ALWAYS_A_SIDE_EFFECT, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {StatementNodeDefinition} from "../blueprintNodeDefinition";
import {execInput} from "../blueprintPins";

const APP_CATEGORY = "App";

export const QUIT_NODE: StatementNodeDefinition = {
    type: "app.quit",
    title: "Quit",
    category: APP_CATEGORY,
    kind: "statement",
    settings: NO_SETTINGS,
    sideEffect: ALWAYS_A_SIDE_EFFECT,
    pins: () => [execInput()],
    emit: context => context.line(`${context.world}.requestQuit();`),
};

export const APP_NODES: readonly StatementNodeDefinition[] = [QUIT_NODE];
