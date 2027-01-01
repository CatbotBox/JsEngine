import type {BlueprintNodeDefinition} from "./blueprintNodeDefinition";
import {ACTION_INPUT_NODES} from "./nodes/actionInputs";
import {APP_NODES} from "./nodes/app";
import {AUDIO_NODES} from "./nodes/audio";
import {CAST_NODES} from "./nodes/casts";
import {CONTACT_NODES} from "./nodes/contacts";
import {CUSTOM_EVENT_NODES} from "./nodes/customEvents";
import {DEBUG_NODES} from "./nodes/debug";
import {ENTITY_NODES} from "./nodes/entities";
import {EVENT_NODES} from "./nodes/events";
import {FIELD_NODES} from "./nodes/fields";
import {FLOW_NODES} from "./nodes/flow";
import {FUNCTION_NODES} from "./nodes/functions";
import {INPUT_NODES} from "./nodes/input";
import {LOGIC_NODES} from "./nodes/logic";
import {MATH_NODES} from "./nodes/math";
import {QUERY_NODES} from "./nodes/queries";
import {RANDOM_NODES} from "./nodes/random";
import {SCENE_NODES} from "./nodes/scene";
import {STRUCTURE_NODES} from "./nodes/structure";
import {TEXT_NODES} from "./nodes/text";
import {TIME_NODES} from "./nodes/time";
import {TWEEN_NODES} from "./nodes/tweens";
import {UI_EVENT_NODES} from "./nodes/ui";
import {VARIABLE_NODES} from "./nodes/variables";
import {VECTOR_NODES} from "./nodes/vectors";

export const BLUEPRINT_NODES: ReadonlyMap<string, BlueprintNodeDefinition> = new Map([
    ...EVENT_NODES,
    ...INPUT_NODES,
    ...ACTION_INPUT_NODES,
    ...CONTACT_NODES,
    ...UI_EVENT_NODES,
    ...CUSTOM_EVENT_NODES,
    ...FLOW_NODES,
    ...TIME_NODES,
    ...MATH_NODES,
    ...LOGIC_NODES,
    ...TEXT_NODES,
    ...RANDOM_NODES,
    ...VECTOR_NODES,
    ...FIELD_NODES,
    ...VARIABLE_NODES,
    ...ENTITY_NODES,
    ...QUERY_NODES,
    ...STRUCTURE_NODES,
    ...CAST_NODES,
    ...TWEEN_NODES,
    ...AUDIO_NODES,
    ...SCENE_NODES,
    ...APP_NODES,
    ...DEBUG_NODES,
    ...FUNCTION_NODES,
].map(definition => [definition.type, definition]));
