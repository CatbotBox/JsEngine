import type {BlueprintNodeDefinition} from "./blueprintNodeDefinition";
import {DEBUG_NODES} from "./nodes/debug";
import {ENTITY_NODES} from "./nodes/entities";
import {EVENT_NODES} from "./nodes/events";
import {FIELD_NODES} from "./nodes/fields";
import {FLOW_NODES} from "./nodes/flow";
import {INPUT_NODES} from "./nodes/input";
import {MATH_NODES} from "./nodes/math";
import {STRUCTURE_NODES} from "./nodes/structure";
import {VARIABLE_NODES} from "./nodes/variables";
import {VECTOR_NODES} from "./nodes/vectors";

export const BLUEPRINT_NODES: ReadonlyMap<string, BlueprintNodeDefinition> = new Map([
    ...EVENT_NODES,
    ...INPUT_NODES,
    ...FLOW_NODES,
    ...MATH_NODES,
    ...VECTOR_NODES,
    ...FIELD_NODES,
    ...VARIABLE_NODES,
    ...ENTITY_NODES,
    ...STRUCTURE_NODES,
    ...DEBUG_NODES,
].map(definition => [definition.type, definition]));
