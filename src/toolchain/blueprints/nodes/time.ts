import {MS_PER_SECOND} from "../blueprintEngineNames";
import {atomic, NO_SETTINGS} from "../blueprintNodeDefinition";
import type {ExpressionNodeDefinition} from "../blueprintNodeDefinition";
import {dataOutput} from "../blueprintPins";

const TIME_CATEGORY = "Time";
const SECONDS_PIN = "seconds";
const TICK_SECONDS_HINT = "tickSeconds";

export const TICK_SECONDS_NODE: ExpressionNodeDefinition = {
    type: "time.tickSeconds",
    title: "Tick Seconds",
    category: TIME_CATEGORY,
    kind: "expression",
    settings: NO_SETTINGS,
    pins: () => [dataOutput(SECONDS_PIN, "number")],
    emit: context => atomic(context.perTick(TICK_SECONDS_HINT, "number", `${context.world}.time.deltaTimeMs / ${context.value(MS_PER_SECOND)}`)),
};

export const TIME_NODES: readonly ExpressionNodeDefinition[] = [TICK_SECONDS_NODE];
