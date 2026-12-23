import type {Entity, World} from "../core";
import {UiNumberField} from "../ui/fields/uiNumberField";
import type {UiNumberValue} from "../ui/fields/uiNumberValue";
import {UiSlider} from "../ui/controls/uiSlider";
import {UiToggle} from "../ui/controls/uiToggle";
import {UiDropdown} from "../ui/dropdown/uiDropdown";
import {UiText} from "../ui/node/uiText";
import {UiTextField} from "../ui/textField/uiTextField";
import {SettingKind} from "./settingComponents";
import type {SettingRow} from "./settingComponents";
import {isSwitch, settingText} from "./settingRules";
import type {SettingData} from "./settingRules";

const NO_TEXT = "";

function numberWidgetOf(world: World, entity: Entity): UiNumberValue | undefined {
    return world.entityManager.getComponent<UiSlider>(entity, UiSlider) ?? world.entityManager.getComponent<UiNumberField>(entity, UiNumberField);
}

export function widgetValueOf(world: World, entity: Entity, row: Readonly<SettingRow>): SettingData | undefined {
    const entityManager = world.entityManager, dropdown = entityManager.getComponent<UiDropdown>(entity, UiDropdown);
    if (dropdown !== undefined) return row.choices[dropdown.selected];
    return entityManager.getComponent<UiToggle>(entity, UiToggle)?.on ?? numberWidgetOf(world, entity)?.value;
}

export function typedTextIn(world: World, entity: Entity): string | undefined {
    const entityManager = world.entityManager;
    return entityManager.hasComponent(entity, UiNumberField) ? undefined : entityManager.getComponent<UiTextField>(entity, UiTextField)?.text;
}

function widgetHolds(world: World, entity: Entity, row: Readonly<SettingRow>): boolean {
    const entityManager = world.entityManager;
    if (isSwitch(row)) return entityManager.hasComponent(entity, UiToggle);
    if (row.kind === SettingKind.Number) return numberWidgetOf(world, entity) !== undefined;
    return row.kind !== SettingKind.Choice || entityManager.getComponent<UiDropdown>(entity, UiDropdown)?.options.length === row.choices.length;
}

function widgetNeededBy(row: Readonly<SettingRow>): string {
    if (isSwitch(row)) return "a UiToggle";
    return row.kind === SettingKind.Number ? "a UiSlider or a UiNumberField" : `a UiDropdown with ${row.choices.length} options`;
}

export function showInWidget(world: World, entity: Entity, row: Readonly<SettingRow>, value: SettingData): void {
    const entityManager = world.entityManager;
    if (!widgetHolds(world, entity, row)) throw new Error(`"${entityManager.nameOf(entity) ?? entity}" shows the ${row.kind} setting "${row.field}", which needs ${widgetNeededBy(row)}`);
    const toggle = entityManager.getComponent<UiToggle>(entity, UiToggle), number = numberWidgetOf(world, entity), dropdown = entityManager.getComponent<UiDropdown>(entity, UiDropdown);
    if (toggle !== undefined) toggle.on = value === true;
    if (number !== undefined) Object.assign(number, {min: row.min, max: row.max, step: row.step, decimals: row.decimals, value});
    if (dropdown !== undefined) dropdown.selected = row.choices.indexOf(String(value));
    const label = number === undefined || !entityManager.hasComponent(entity, UiNumberField) ? entityManager.getComponent<UiTextField>(entity, UiTextField) ?? entityManager.getComponent<UiText>(entity, UiText) : undefined;
    const text = settingText(row, value), keepsOwnText = dropdown !== undefined || (isSwitch(row) && row.onText + row.offText === NO_TEXT);
    if (label !== undefined && !keepsOwnText && label.text !== text) label.text = text;
}
