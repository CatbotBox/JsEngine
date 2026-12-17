import {upperFirst} from "./blueprintNames";
import {EXEC_IN, EXEC_THEN} from "./blueprintPins";

export const SCRIPT_CALL_NODE_TYPE = "script.call";
export const FUNCTION_ENTRY_NODE_TYPE = "function.entry";
export const FUNCTION_RETURN_NODE_TYPE = "function.return";
export const FUNCTION_CALL_NODE_TYPE = "function.call";
export const CUSTOM_EVENT_NODE_TYPE = "event.custom";
export const RAISE_EVENT_NODE_TYPE = "event.raise";
export const FUNCTION_SETTING = "function";
export const EVENT_SETTING = "event";
export const PARAMETERS_SETTING = "parameters";
export const WORLD_PARAMETER = "world";
export const ENTITY_PARAMETER = "entity";
export const CALL_RESULT_PIN = "result";
export const CALL_RESERVED_PINS: readonly string[] = [EXEC_IN, EXEC_THEN];
export const RESERVED_PARAMETER_NAMES: readonly string[] = [WORLD_PARAMETER, ENTITY_PARAMETER, EXEC_IN, EXEC_THEN];
export const UNUSABLE_NAMES: ReadonlySet<string> = new Set([
    "arguments", "await", "break", "case", "catch", "class", "const", "constructor", "continue", "debugger", "default", "delete", "do", "else", "enum",
    "eval", "export", "extends", "false", "finally", "for", "function", "if", "implements", "import", "in", "instanceof", "interface", "let", "new",
    "null", "package", "private", "protected", "public", "return", "static", "super", "switch", "this", "throw", "true", "try", "typeof", "var",
    "void", "while", "with", "yield", "globalThis", "undefined", "console", "NaN", "Infinity", "Math", "JSON", "Object", "Array", "Number", "String",
    "Boolean", "Symbol", "Error", "Promise", "Map", "Set",
]);

const RAISE_METHOD_PREFIX = "raise";

export function raiseMethodName(event: string): string {
    return `${RAISE_METHOD_PREFIX}${upperFirst(event)}`;
}
