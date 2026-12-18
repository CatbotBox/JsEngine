import {DEFAULT_BLUEPRINT_ROLES} from "../../engine/blueprints/blueprintDocument";
import type {BlueprintDocument} from "../../engine/blueprints/blueprintDocument";
import {blueprintFileText} from "../../engine/blueprints/blueprintFile";
import {blueprintNamingOf, freeBlueprintNameOf, newBlueprintNameProblem, newBlueprintPathOf} from "./blueprintNaming";
import {blueprintComponentNameOf} from "./blueprints/blueprintComponentNames";
import {freshNodeId} from "./blueprints/blueprintGraphJson";
import {CREATE_TEXT, createProjectFile} from "./projectCreations";
import {BLUEPRINTS_OPEN_IN_APP_EDITOR_TEXT} from "./projectOpening";
import type {ProjectPanelState} from "./projectPanelState";

export const FALLBACK_BLUEPRINT_CATEGORY = "Blueprints";
export const CREATE_BLUEPRINT_LABEL = "Create Blueprint";
export const BLUEPRINT_NAME_LABEL = "Blueprint name (its component is named after it)";

const TICK_EVENT_TYPE = "event.tick";
const FIRST_NODE_AT = [0, 0] as const;
const NO_NODE_IDS: ReadonlySet<string> = new Set<string>();

export function newBlueprintDocument(componentName: string, category: string): BlueprintDocument {
    return {
        component: {name: componentName, category, requires: [], includeDisabled: false},
        variables: [],
        settings: {after: [], before: [], roles: DEFAULT_BLUEPRINT_ROLES, predicted: false},
        nodes: [{id: freshNodeId(TICK_EVENT_TYPE, NO_NODE_IDS), type: TICK_EVENT_TYPE, at: FIRST_NODE_AT, values: {}}],
        links: [],
        functions: [],
    };
}

export function newBlueprintCategoryOf(projectName: string): string {
    return projectName.trim() === "" ? FALLBACK_BLUEPRINT_CATEGORY : projectName.trim();
}

export async function createProjectBlueprint(panel: ProjectPanelState, folder: string): Promise<void> {
    const workspace = panel.workspace;
    const naming = await blueprintNamingOf(workspace).catch((error: unknown) => {
        workspace.reportError(error);
        return undefined;
    });
    if (naming === undefined) return;
    const problemOf = (name: string): string | undefined => newBlueprintNameProblem(naming, folder, name);
    const name = await panel.services.prompts.askForText({title: "New blueprint", label: BLUEPRINT_NAME_LABEL, initialValue: freeBlueprintNameOf(problemOf), confirmText: CREATE_TEXT, validate: problemOf});
    if (name === undefined) return;
    const problem = problemOf(name);
    if (problem !== undefined) {
        workspace.notice("warn", problem);
        return;
    }
    const path = newBlueprintPathOf(folder, name);
    const document = newBlueprintDocument(blueprintComponentNameOf(name), newBlueprintCategoryOf(workspace.session.project.name));
    if (!await createProjectFile(panel, CREATE_BLUEPRINT_LABEL, path, blueprintFileText(document))) return;
    if (panel.services.openBlueprint === undefined) workspace.notice("info", `Created ${path}; ${BLUEPRINTS_OPEN_IN_APP_EDITOR_TEXT}`);
    else panel.services.openBlueprint(path);
}
