import type {Entity} from "@jsengine/engine/core";
import type {EditorFieldDescription} from "../../editorProtocol";
import {blueprintValueExpectation, chooseNodeSetting, editedSettingsOf, filterSettingsOf, graphPaletteOf, NO_SETTING_LABEL, nodeSettingKeysOf, setSetting, settingChoicesOf} from "../../model/blueprints";
import type {BlueprintEditor, BlueprintNode, BlueprintNodeLayout} from "../../model/blueprints";
import type {FieldValueCommit} from "../../model/fieldValueEdits";
import {detailsText} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildSection, detailsRows} from "./blueprintDetailsSections";
import {shownLiteralOf, storedLiteralOf} from "./blueprintLiteralFields";
import {blueprintNamePickerDrawer} from "./blueprintNamePicker";
import {buildNodeFilters} from "./blueprintNodeFilterDetails";
import type {PickerChoice} from "./pickerDrawer";

export const SETTINGS_SECTION_KEY = "settings";
export const SETTINGS_HEADING = "Settings";
export const BLUEPRINT_COUNT_SETTING = "count";
export const SETTING_SEARCH_PLACEHOLDER = "Search";
export const NO_SETTING_TEXT = NO_SETTING_LABEL;

const COUNT_TYPE = "integer";
const COUNT_FIELD: EditorFieldDescription = {key: BLUEPRINT_COUNT_SETTING, kind: COUNT_TYPE};
const NO_SETTING = "";

export function settingsTypeName(nodeId: string): string {
    return `blueprint.node.${nodeId}.settings`;
}

export function shownSettingKeysOf(node: BlueprintNodeLayout, stored: BlueprintNode, offeredKeys: readonly string[]): readonly string[] {
    const edited = editedSettingsOf(stored.type);
    return offeredKeys.filter(key => !edited.includes(key) && !node.pins.some(placed => placed.pin.name === key));
}

function pickedKeysOf(editor: BlueprintEditor, stored: BlueprintNode, keys: readonly string[]): readonly string[] {
    const palette = graphPaletteOf(editor);
    return keys.filter(key => typeof stored.values[key] === "string" || settingChoicesOf(palette, stored.type, key).length > 0);
}

function choicesOf(editor: BlueprintEditor, type: string, key: string): readonly PickerChoice[] {
    return settingChoicesOf(graphPaletteOf(editor), type, key).map(choice => ({label: choice.value, value: choice.value}));
}

function pickedCommit(editor: BlueprintEditor, nodeId: string, type: string, key: string): FieldValueCommit {
    return async (_before, after) => {
        const value = after[0], choice = settingChoicesOf(graphPaletteOf(editor), type, key).find(each => each.value === value);
        return choice !== undefined && chooseNodeSetting(editor, nodeId, key, choice) ? [choice.value] : undefined;
    };
}

function countCommit(build: BlueprintDetailsBuild, nodeId: string): FieldValueCommit {
    return async (_before, after) => {
        const count = storedLiteralOf(COUNT_TYPE, after[0]);
        if (count === undefined) build.workspace.notice("warn", `${BLUEPRINT_COUNT_SETTING} takes ${blueprintValueExpectation(COUNT_TYPE)}`);
        return count !== undefined && setSetting(build.canvas.editor, nodeId, BLUEPRINT_COUNT_SETTING, count) ? [count] : undefined;
    };
}

interface SettingRowsPlan {
    readonly typeName: string;
    readonly fields: readonly EditorFieldDescription[];
    readonly counted: boolean;
    readonly notedKeys: readonly string[];
}

function settingRowsPlanOf(editor: BlueprintEditor, node: BlueprintNodeLayout, stored: BlueprintNode): SettingRowsPlan {
    const filters = filterSettingsOf(stored.type);
    const keys = shownSettingKeysOf(node, stored, nodeSettingKeysOf(graphPaletteOf(editor), stored.type, stored.values)).filter(key => !filters.includes(key));
    const counted = typeof stored.values[BLUEPRINT_COUNT_SETTING] === "number";
    const picked = pickedKeysOf(editor, stored, keys.filter(key => key !== BLUEPRINT_COUNT_SETTING || !counted));
    const fields: EditorFieldDescription[] = [...(counted ? [COUNT_FIELD] : []), ...picked.map((key): EditorFieldDescription => ({key, kind: "string", nullable: false}))];
    const notedKeys = keys.filter(key => !(counted && key === BLUEPRINT_COUNT_SETTING) && !picked.includes(key) && stored.values[key] !== undefined);
    return {typeName: settingsTypeName(node.id), fields, counted, notedKeys};
}

function buildSettingRows(build: BlueprintDetailsBuild, parent: Entity, node: BlueprintNodeLayout, stored: BlueprintNode, plan: SettingRowsPlan): Entity[] {
    const {look, canvas} = build, editor = canvas.editor, {typeName, fields} = plan;
    const valueOf = (key: string) => editor.document?.nodes.find(candidate => candidate.id === node.id)?.values[key] ?? stored.values[key];
    const parts = fields.length === 0 ? [] : detailsRows(build, parent, typeName, {
        typeName,
        fields,
        valuesOf: key => [key === BLUEPRINT_COUNT_SETTING ? shownLiteralOf(COUNT_TYPE, valueOf(key)) : valueOf(key) ?? NO_SETTING],
        commitOf: field => field.key === BLUEPRINT_COUNT_SETTING ? countCommit(build, node.id) : pickedCommit(editor, node.id, stored.type, field.key),
        endGesture: coalesceKey => editor.endGesture(coalesceKey),
        drawerOf: (context, values) => context.field.key === BLUEPRINT_COUNT_SETTING ? undefined : blueprintNamePickerDrawer(context, {
            placeholder: SETTING_SEARCH_PLACEHOLDER,
            emptyLabel: NO_SETTING_TEXT,
            choices: () => choicesOf(editor, stored.type, context.field.key),
        }, values),
    });
    if (plan.counted) build.refreshers.push(() => build.form.show(typeName, BLUEPRINT_COUNT_SETTING, [shownLiteralOf(COUNT_TYPE, valueOf(BLUEPRINT_COUNT_SETTING))]));
    plan.notedKeys.forEach((key, index) => parts.push(detailsText(build, parent, `setting${index}`, `${key}: ${JSON.stringify(stored.values[key])}`, look.note)));
    return parts;
}

export function buildNodeSettings(build: BlueprintDetailsBuild, root: Entity, node: BlueprintNodeLayout, stored: BlueprintNode): Entity[] {
    const plan = settingRowsPlanOf(build.canvas.editor, node, stored), filters = buildNodeFilters(build, root, stored);
    if (plan.fields.length === 0 && plan.notedKeys.length === 0) return filters;
    return [buildSection(build, root, {key: SETTINGS_SECTION_KEY, heading: SETTINGS_HEADING, addOrNone: undefined}, content => buildSettingRows(build, content, node, stored, plan)), ...filters];
}
