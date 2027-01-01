import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import type {BlueprintCatalogFunction, BlueprintCatalogParameter} from "../blueprintCatalog";
import {COLOR} from "../blueprintEngineNames";
import {CALL_RESULT_PIN, FUNCTION_SETTING, SCRIPT_CALL_NODE_TYPE} from "../blueprintInteropNames";
import {atomic} from "../blueprintNodeDefinition";
import type {NodeLabel, StatementContext, StatementNodeDefinition} from "../blueprintNodeDefinition";
import {dataInput, dataOutput, EXEC_THEN, execInput, execOutput, optionalInput} from "../blueprintPins";
import type {BlueprintPin} from "../blueprintPins";

export const FUNCTIONS_CATEGORY = "Functions";
const CALL_TITLE_PREFIX = "Call ";
export const RESULT_SUFFIX = "Result";
export const ARGUMENT_SEPARATOR = ", ";
const KEY_SEPARATOR = "#";
const SKIPPED_ARGUMENT = "undefined";
const NOT_FOUND = -1;

export function packedColorText(context: StatementContext, packed: string): string {
    return `${context.value(COLOR)}.packedRgb(${packed})`;
}

function scriptCallPins(callable: BlueprintCatalogFunction): BlueprintPin[] {
    const parameters = callable.parameters.map(parameter => parameter.optional ? optionalInput(parameter.name, parameter.type) : dataInput(parameter.name, parameter.type));
    const result = callable.result === undefined ? [] : [dataOutput(CALL_RESULT_PIN, callable.result)];
    return [execInput(), ...parameters, execOutput(), ...result];
}

function argumentText(context: StatementContext, {name, takesColor}: BlueprintCatalogParameter): string {
    const text = context.input(name).text;
    return takesColor === true ? packedColorText(context, text) : text;
}

function scriptArguments(context: StatementContext, callable: BlueprintCatalogFunction): string[] {
    const lastGiven = callable.parameters.findLastIndex(parameter => context.isGiven(parameter.name));
    const passed = callable.parameters.filter((_, index) => index <= lastGiven);
    const values = passed.map(parameter => context.isGiven(parameter.name) ? argumentText(context, parameter) : SKIPPED_ARGUMENT);
    return callable.takesWorld ? [context.world, ...values] : values;
}

function scriptCallLabel(values: SceneJsonObject): NodeLabel | undefined {
    const key = values[FUNCTION_SETTING];
    const separator = typeof key === "string" ? key.lastIndexOf(KEY_SEPARATOR) : NOT_FOUND;
    if (typeof key !== "string" || separator === NOT_FOUND) return undefined;
    return {title: `${CALL_TITLE_PREFIX}${key.slice(separator + KEY_SEPARATOR.length)}`, category: key.slice(0, separator)};
}

export const SCRIPT_CALL_NODE: StatementNodeDefinition = {
    type: SCRIPT_CALL_NODE_TYPE,
    title: "Call Function",
    category: FUNCTIONS_CATEGORY,
    kind: "statement",
    settings: [FUNCTION_SETTING],
    pins: setup => {
        const callable = setup.projectFunction(FUNCTION_SETTING);
        return callable === undefined ? undefined : scriptCallPins(callable);
    },
    labelOf: scriptCallLabel,
    emit: context => {
        const callable = context.settings.projectFunction(FUNCTION_SETTING);
        context.callsScript();
        const call = `${context.value(callable.source)}(${scriptArguments(context, callable).join(ARGUMENT_SEPARATOR)})`;
        if (callable.result === undefined || !context.isRead(CALL_RESULT_PIN)) {
            context.line(`${call};`);
        } else {
            const result = context.local(`${callable.name}${RESULT_SUFFIX}`);
            context.line(`const ${result} = ${call};`);
            context.give(CALL_RESULT_PIN, atomic(result));
        }
        context.exec(EXEC_THEN);
    },
};
