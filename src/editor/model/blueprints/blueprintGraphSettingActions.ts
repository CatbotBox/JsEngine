import type {BlueprintDocument, BlueprintRoles} from "../../../engine/blueprints/blueprintDocument";
import type {BlueprintReport} from "../../project/blueprintReportApi";
import {blueprintComponentNameOf, blueprintComponentNameProblem, blueprintDeclaredNamesOf} from "./blueprintComponentNames";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import type {BlueprintEdit} from "./blueprintGraphJson";
import {withComponentCategory, withComponentName, withIncludeDisabled, withNameListed, withoutListedName, withPredicted, withRoles} from "./blueprintGraphSettingEdits";
import type {BlueprintNameList} from "./blueprintGraphSettingEdits";

export interface BlueprintNameListLabels {
    readonly heading: string;
    readonly add: string;
    readonly remove: string;
}

export const RENAME_COMPONENT_LABEL = "Rename Component";
export const SET_CATEGORY_LABEL = "Set Category";
export const SET_INCLUDE_DISABLED_LABEL = "Set Includes Disabled Entities";
export const SET_ROLES_LABEL = "Set Roles";
export const SET_PREDICTED_LABEL = "Set Predicted";
export const EMPTY_CATEGORY_PROBLEM = "A category cannot be empty";
export const NAME_LIST_LABELS: Readonly<Record<BlueprintNameList, BlueprintNameListLabels>> = {
    requires: {heading: "Requires", add: "Require Component", remove: "Stop Requiring Component"},
    after: {heading: "Runs after", add: "Run After System", remove: "Stop Running After System"},
    before: {heading: "Runs before", add: "Run Before System", remove: "Stop Running Before System"},
};

const NO_NAMES: readonly string[] = [];

function appliedToFile(editor: BlueprintGraphEditing, label: string, edit: BlueprintEdit): boolean {
    return editor.applyToFile(label, edit, editor.graph);
}

export function knownBlueprintNamesOf(reportOrNone: BlueprintReport | undefined): ReadonlySet<string> {
    return new Set([...reportOrNone?.components ?? NO_NAMES, ...reportOrNone?.systems ?? NO_NAMES]);
}

export function listedNamesOf(document: BlueprintDocument, list: BlueprintNameList): readonly string[] {
    return list === "requires" ? document.component.requires : document.settings[list];
}

export function nameListChoicesOf(document: BlueprintDocument, list: BlueprintNameList, reportOrNone: BlueprintReport | undefined): readonly string[] {
    const known = (list === "requires" ? reportOrNone?.components : reportOrNone?.systems) ?? NO_NAMES;
    const own = blueprintDeclaredNamesOf(document.component.name);
    const taken = new Set([...own, ...(list === "requires" ? document.component.requires : [...document.settings.after, ...document.settings.before])]);
    return known.filter(name => !taken.has(name));
}

export function componentRenameProblem(name: string, takenNames: ReadonlySet<string>): string | undefined {
    return blueprintComponentNameProblem(blueprintComponentNameOf(name), takenNames);
}

export function renameComponent(editor: BlueprintGraphEditing, name: string): boolean {
    return appliedToFile(editor, RENAME_COMPONENT_LABEL, state => withComponentName(state, blueprintComponentNameOf(name)));
}

export function setCategory(editor: BlueprintGraphEditing, category: string): boolean {
    return appliedToFile(editor, SET_CATEGORY_LABEL, state => withComponentCategory(state, category.trim()));
}

export function setIncludeDisabled(editor: BlueprintGraphEditing, included: boolean): boolean {
    return appliedToFile(editor, SET_INCLUDE_DISABLED_LABEL, state => withIncludeDisabled(state, included));
}

export function setRoles(editor: BlueprintGraphEditing, roles: BlueprintRoles): boolean {
    return appliedToFile(editor, SET_ROLES_LABEL, state => withRoles(state, roles));
}

export function setPredicted(editor: BlueprintGraphEditing, predicted: boolean): boolean {
    return appliedToFile(editor, SET_PREDICTED_LABEL, state => withPredicted(state, predicted));
}

export function addListedName(editor: BlueprintGraphEditing, list: BlueprintNameList, name: string): boolean {
    return appliedToFile(editor, NAME_LIST_LABELS[list].add, state => withNameListed(state, list, name));
}

export function removeListedName(editor: BlueprintGraphEditing, list: BlueprintNameList, index: number): boolean {
    return appliedToFile(editor, NAME_LIST_LABELS[list].remove, state => withoutListedName(state, list, index));
}
