import type {Entity, World} from "@jsengine/engine/core";
import type {SceneJsonValue} from "@jsengine/engine/scene";
import {UiText, UiToggle} from "@jsengine/engine/ui";
import type {EditorFieldValue, NumberFieldDescription} from "../../editorProtocol";
import {POSITIVE_INFINITY_WIRE} from "../../model/fieldValueText";
import {flagStateOf, isNullValue, isUncappedValue, NONE_FLAG_TEXT, NULL_NUMBER_PLACEHOLDER, UNCAPPED_FLAG_TEXT, UNCAPPED_PLACEHOLDER} from "../../model/numberFieldFlags";
import {plainButton, widgetOf} from "./inspectorDrawer";
import type {DrawerContext} from "./inspectorDrawer";

export interface NumberFlag {
    readonly toggle: Entity;
    readonly placeholder: string;
    readonly onValue: SceneJsonValue;

    test(value: EditorFieldValue): boolean;
}

interface NumberFlagKind {
    readonly name: string;
    readonly text: string;
    readonly placeholder: string;
    readonly onValue: SceneJsonValue;

    test(value: EditorFieldValue): boolean;
}

const NONE_FLAG: NumberFlagKind = {name: "none", text: NONE_FLAG_TEXT, placeholder: NULL_NUMBER_PLACEHOLDER, onValue: null, test: isNullValue};
const UNCAPPED_FLAG: NumberFlagKind = {name: "uncapped", text: UNCAPPED_FLAG_TEXT, placeholder: UNCAPPED_PLACEHOLDER, onValue: POSITIVE_INFINITY_WIRE, test: isUncappedValue};

export function isUncappedNumber(field: NumberFieldDescription): boolean {
    return field.kind === "number" && field.uncapped === true;
}

export function numberFlagKinds(field: NumberFieldDescription): NumberFlagKind[] {
    return [...field.nullable === true ? [NONE_FLAG] : [], ...isUncappedNumber(field) ? [UNCAPPED_FLAG] : []];
}

export function spawnNumberFlags(context: DrawerContext, field: NumberFieldDescription, values: readonly EditorFieldValue[]): NumberFlag[] {
    return numberFlagKinds(field).map(kind => ({
        toggle: context.spawn(kind.name, [Object.assign(new UiToggle(), flagStateOf(values, kind.test)), plainButton(), Object.assign(new UiText(), {text: kind.text})]),
        placeholder: kind.placeholder,
        onValue: kind.onValue,
        test: kind.test,
    }));
}

export function coveringPlaceholderOf(field: NumberFieldDescription, values: readonly EditorFieldValue[]): string | undefined {
    return numberFlagKinds(field).find(kind => flagStateOf(values, kind.test).on)?.placeholder;
}

export function coveringFlagOf(flags: readonly NumberFlag[], values: readonly EditorFieldValue[]): NumberFlag | undefined {
    return flags.find(flag => flagStateOf(values, flag.test).on);
}

export function showNumberFlags(world: World, flags: readonly NumberFlag[], values: readonly EditorFieldValue[]): boolean {
    let shown = true;
    for (const flag of flags) {
        const toggle = widgetOf(world, flag.toggle, UiToggle);
        if (toggle === undefined) shown = false;
        else Object.assign(toggle, flagStateOf(values, flag.test));
    }
    return shown;
}
