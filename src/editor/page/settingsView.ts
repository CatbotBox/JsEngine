import type {SceneJsonValue} from "../../engine/scene";
import type {Entity} from "../../engine/core";
import type {EditorMode, EditorResourceDescription, EditorResourceDetails, SetFieldResult} from "../editorProtocol";
import {SETTINGS_ACTION_HOOK, SETTINGS_RESOURCE_HOOK} from "../project/editorUiHooks";
import type {SettingsAction} from "../project/editorUiHooks";
import {showChoicePopup} from "./choicePopup";
import type {Choice} from "./choicePopup";
import {isHiddenResource} from "../model/componentVisibility";
import {createButton, createElement, isFocusWithin} from "./dom";
import {CoalescedRefresh, ENTITY_LIST_POLL_INTERVAL_MS, SELECTED_ENTITY_PLAY_POLL_INTERVAL_MS} from "../model/editorRefresh";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {fieldLabelElement} from "./fieldEditorBase";
import type {FieldEditor, FieldEditorServices} from "./fieldEditorBase";
import {workspaceFieldServices} from "./fieldEditorServices";
import {createFieldEditor} from "./fieldEditors";
import type {RotationEulerCache} from "../model/rotationEulerCache";
import type {UndoStack} from "../model/undoStack";

const NO_RESOURCES_TEXT = "The world holds no registered resource.";
const SCENE_BADGE_TEXT = "scene";
const DATA_ASSET_BADGE_TEXT = "data asset";
const LIVE_TEXT = "live";
const SCENE_BADGE_TITLE = "Saved with the active scene";
const DATA_ASSET_BADGE_TITLE = "Edits are written to its data asset file";
const LIVE_BADGE_TITLE = "Changes apply to the running game and are discarded when it stops";
const EDITING_NOTE = "Resources are saved with the active scene; those loaded from a data asset are written to that file as you edit.";
const PLAYING_NOTE = "Resources are live: changes apply to the running game and are discarded when it stops.";
const NO_FIELDS_TEXT = "No fields";
const ADD_TEXT = "Add Resource";
const ADD_TITLE = "Add a registered resource to the world, saved with the active scene";
const ADD_WHILE_PLAYING_TITLE = "Stop the game to add a resource";
const ADD_SEARCH_PLACEHOLDER = "Search resources";
const NO_ADDABLE_RESOURCES_TEXT = "Every registered resource is already in the world";
const REMOVE_TEXT = "Remove";
const REMOVE_WHILE_PLAYING_TITLE = "Stop the game to remove a resource";
const LIVE_CLASS = "live";
const NO_ENTITIES: readonly Entity[] = [];

type IntervalHandle = ReturnType<typeof setInterval>;

function isEditing(mode: EditorMode): boolean {
    return mode === "edit";
}

function settingsActionButton(button: HTMLButtonElement, action: SettingsAction): HTMLButtonElement {
    button.setAttribute(SETTINGS_ACTION_HOOK, action);
    return button;
}

function byName(a: string, b: string): number {
    return a.localeCompare(b);
}

class ResourceView {
    public readonly element: HTMLElement;
    private readonly source: HTMLElement;
    private readonly badge: HTMLElement;
    private readonly removeButton: HTMLButtonElement;
    private readonly editors = new Map<string, FieldEditor>();
    private dataAssetPath: string | null = null;

    public constructor(private readonly settings: SettingsView, private readonly description: EditorResourceDescription) {
        const document = settings.document;
        const typeName = description.typeName;
        this.element = createElement(document, "section", "settings-resource");
        this.element.setAttribute(SETTINGS_RESOURCE_HOOK, typeName);
        const header = createElement(document, "header", "settings-resource-header");
        this.source = createElement(document, "span", "settings-resource-source");
        this.badge = createElement(document, "span", "component-badge");
        this.removeButton = settingsActionButton(createButton(document, {
            className: "settings-resource-remove",
            text: REMOVE_TEXT,
            title: `Remove ${typeName} from the world`,
            onClick: () => void settings.removeResource(typeName),
        }), "remove");
        header.append(createElement(document, "span", "settings-resource-name", typeName), this.source, this.badge, this.removeButton);
        const fields = createElement(document, "fieldset", "settings-resource-fields");
        fields.setAttribute("aria-label", `${typeName} fields`);
        if (description.fields.length === 0) fields.append(createElement(document, "p", "component-empty", NO_FIELDS_TEXT));
        for (const field of description.fields) {
            const label = fieldLabelElement(document, field.key, field);
            const editor = createFieldEditor(document, {
                typeName,
                field,
                entities: NO_ENTITIES,
                label,
                services: settings.fieldServices,
                commit: async (_before, after, coalesceKey) => {
                    const value = after[0];
                    if (value === undefined) return undefined;
                    const result = await settings.setResourceField(typeName, field.key, value, coalesceKey);
                    return result === undefined ? undefined : [result.value];
                },
            });
            const row = createElement(document, "div", "field-row");
            row.append(label, editor.element);
            fields.append(row);
            this.editors.set(field.key, editor);
        }
        this.element.append(header, fields);
    }

    public show(details: EditorResourceDetails, mode: EditorMode): void {
        this.dataAssetPath = details.dataAssetPath;
        this.source.textContent = details.dataAssetPath ?? "";
        this.source.title = details.dataAssetPath === null ? "" : `Loaded from the data asset ${details.dataAssetPath}`;
        this.showMode(mode);
        for (const [key, editor] of this.editors) {
            const value = details.fields[key];
            if (value !== undefined) editor.show([value]);
        }
    }

    public showMode(mode: EditorMode): void {
        const editing = isEditing(mode);
        const fromDataAsset = this.dataAssetPath !== null;
        const typeName = this.description.typeName;
        this.badge.textContent = !editing ? LIVE_TEXT : fromDataAsset ? DATA_ASSET_BADGE_TEXT : SCENE_BADGE_TEXT;
        this.badge.title = !editing ? LIVE_BADGE_TITLE : fromDataAsset ? DATA_ASSET_BADGE_TITLE : SCENE_BADGE_TITLE;
        this.badge.classList.toggle(LIVE_CLASS, !editing);
        this.removeButton.disabled = !editing || fromDataAsset;
        this.removeButton.title = !editing ? REMOVE_WHILE_PLAYING_TITLE
            : fromDataAsset ? `${typeName} comes from the data asset ${this.dataAssetPath}; take it out of the project manifest's resources to remove it`
            : `Remove ${typeName} from the world`;
    }

    public showEntityChoices(): void {
        for (const editor of this.editors.values()) editor.showEntityChoices();
    }
}

export class SettingsView {
    public readonly document: Document;
    public readonly fieldServices: FieldEditorServices;
    private readonly note: HTMLElement;
    private readonly addButton: HTMLButtonElement;
    private readonly resourceList: HTMLElement;
    private readonly resourcesEmpty: HTMLElement;
    private readonly refresher = new CoalescedRefresh(() => this.refresh());
    private resourceViews = new Map<string, ResourceView>();
    private visible = false;
    private timer: IntervalHandle | undefined;
    private shownMode: EditorMode | undefined;
    private shownHistory: UndoStack | undefined;
    private shownHistoryDepth = 0;
    private editGeneration = 0;
    private schemasStale = false;

    public constructor(container: HTMLElement, private readonly workspace: EditorWorkspace, rotations: RotationEulerCache) {
        const document = container.ownerDocument;
        this.document = document;
        this.fieldServices = workspaceFieldServices(workspace, rotations);
        const toolbar = createElement(document, "div", "settings-toolbar");
        this.note = createElement(document, "span", "settings-note");
        this.addButton = settingsActionButton(createButton(document, {className: "", text: ADD_TEXT, title: ADD_TITLE, onClick: () => this.chooseResourceToAdd()}), "add");
        const refreshButton = settingsActionButton(createButton(document, {className: "", text: "Refresh", title: "Read the resources again", onClick: () => this.refresher.trigger()}), "refresh");
        toolbar.append(this.note, this.addButton, refreshButton);
        const body = createElement(document, "div", "settings-body");
        const resources = createElement(document, "section", "settings-resources");
        resources.append(createElement(document, "h3", "settings-heading", "Resources"));
        this.resourcesEmpty = createElement(document, "p", "settings-empty", NO_RESOURCES_TEXT);
        this.resourcesEmpty.hidden = true;
        this.resourceList = createElement(document, "div", "settings-resource-list");
        resources.append(this.resourcesEmpty, this.resourceList);
        body.append(resources);
        container.replaceChildren(toolbar, body);

        workspace.on("state", () => this.stateChanged());
        workspace.on("sceneLoaded", () => this.refresher.trigger());
        workspace.on("entities", () => {
            for (const view of this.resourceViews.values()) view.showEntityChoices();
        });
        workspace.on("schemas", () => {
            this.schemasStale = true;
            this.refresher.trigger();
        });
        this.stateChanged();
    }

    public setVisible(visible: boolean): void {
        if (this.visible === visible) return;
        this.visible = visible;
        this.restartPolling();
        if (visible) this.refresher.trigger();
    }

    public setResourceField(typeName: string, key: string, value: SceneJsonValue, coalesceKey: string | undefined): Promise<SetFieldResult | undefined> {
        this.editGeneration++;
        return this.workspace.setResourceField(typeName, key, value, coalesceKey);
    }

    public async removeResource(typeName: string): Promise<void> {
        this.editGeneration++;
        if (await this.workspace.removeResource(typeName)) this.refresher.trigger();
    }

    private async addResource(typeName: string): Promise<void> {
        this.editGeneration++;
        if (await this.workspace.addResource(typeName)) this.refresher.trigger();
    }

    private chooseResourceToAdd(): void {
        const workspace = this.workspace;
        showChoicePopup(this.document, this.addButton, {
            ariaLabel: ADD_TEXT,
            searchPlaceholder: ADD_SEARCH_PLACEHOLDER,
            emptyText: NO_ADDABLE_RESOURCES_TEXT,
            loadChoices: async () => {
                const listed = await workspace.request({op: "listSettings"});
                const present = new Set(listed.resources.map(resource => resource.typeName));
                return [...workspace.resourceSchemas.values()]
                    .filter(schema => !isHiddenResource(schema) && !present.has(schema.typeName))
                    .map(schema => schema.typeName)
                    .sort(byName)
                    .map((typeName): Choice<string> => ({label: typeName, value: typeName, key: typeName}));
            },
            choose: typeName => void this.addResource(typeName),
        });
    }

    private stateChanged(): void {
        const workspace = this.workspace;
        const history = workspace.undo;
        if (history !== this.shownHistory || history.depth !== this.shownHistoryDepth) {
            this.shownHistory = history;
            this.shownHistoryDepth = history.depth;
            this.refresher.trigger();
        }
        const mode = workspace.mode;
        if (mode === this.shownMode) return;
        this.shownMode = mode;
        const editing = isEditing(mode);
        this.note.textContent = editing ? EDITING_NOTE : PLAYING_NOTE;
        this.addButton.disabled = !editing;
        this.addButton.title = editing ? ADD_TITLE : ADD_WHILE_PLAYING_TITLE;
        for (const view of this.resourceViews.values()) view.showMode(mode);
        this.restartPolling();
        this.refresher.trigger();
    }

    private restartPolling(): void {
        if (this.timer !== undefined) clearInterval(this.timer);
        this.timer = undefined;
        if (!this.visible) return;
        const intervalMs = isEditing(this.workspace.mode) ? ENTITY_LIST_POLL_INTERVAL_MS : SELECTED_ENTITY_PLAY_POLL_INTERVAL_MS;
        this.timer = setInterval(() => this.refresher.trigger(), intervalMs);
    }

    private async refresh(): Promise<void> {
        const workspace = this.workspace;
        if (!this.visible || workspace.closed) return;
        const generation = this.editGeneration;
        try {
            const listed = await workspace.request({op: "listSettings"});
            const shown = listed.resources.filter(resource => !isHiddenResource(workspace.resourceSchemas.get(resource.typeName)));
            const details = await Promise.all(shown.map(resource => this.resourceDetails(resource.typeName)));
            if (generation !== this.editGeneration) return;
            this.showResources(details.filter((entry): entry is EditorResourceDetails => entry !== undefined));
        } catch (error) {
            workspace.reportError(error);
        }
    }

    private async resourceDetails(typeName: string): Promise<EditorResourceDetails | undefined> {
        try {
            return await this.workspace.request({op: "getResource", typeName});
        } catch {
            return undefined;
        }
    }

    private showResources(details: readonly EditorResourceDetails[]): void {
        if (this.schemasStale && !isFocusWithin(this.resourceList)) {
            this.resourceViews = new Map();
            this.resourceList.replaceChildren();
            this.schemasStale = false;
        }
        const present = new Set(details.map(entry => entry.typeName));
        for (const [typeName, view] of this.resourceViews) {
            if (present.has(typeName)) continue;
            view.element.remove();
            this.resourceViews.delete(typeName);
        }
        const mode = this.workspace.mode;
        let position = 0;
        for (const entry of details) {
            let view = this.resourceViews.get(entry.typeName);
            if (view === undefined) {
                const description = this.workspace.resourceSchemas.get(entry.typeName);
                if (description === undefined) continue;
                view = new ResourceView(this, description);
                this.resourceViews.set(entry.typeName, view);
            }
            view.show(entry, mode);
            const atPosition = this.resourceList.children.item(position);
            if (atPosition !== view.element) this.resourceList.insertBefore(view.element, atPosition);
            position++;
        }
        this.resourcesEmpty.hidden = this.resourceViews.size > 0;
    }
}
