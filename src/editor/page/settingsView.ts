import type {SceneJsonValue} from "../../engine/scene";
import type {Entity} from "../../engine/core";
import type {EditorMode, EditorResourceDescription, EditorResourceDetails, SetFieldResult} from "../editorProtocol";
import {SETTINGS_ACTION_HOOK, SETTINGS_RESOURCE_HOOK} from "../project/editorUiHooks";
import type {SettingsAction} from "../project/editorUiHooks";
import {showChoicePopup} from "./choicePopup";
import type {Choice} from "./choicePopup";
import {createButton, createElement, isFocusWithin} from "./dom";
import {CoalescedRefresh} from "../model/editorRefresh";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {fieldLabelElement} from "./fieldEditorBase";
import type {FieldEditor, FieldEditorServices} from "./fieldEditorBase";
import {workspaceFieldServices} from "./fieldEditorServices";
import {createFieldEditor} from "./fieldEditors";
import type {RotationEulerCache} from "../model/rotationEulerCache";
import {
    ADD_RESOURCE_SEARCH_PLACEHOLDER,
    ADD_RESOURCE_TEXT,
    NO_ADDABLE_RESOURCES_TEXT,
    NO_RESOURCES_TEXT,
    REFRESH_SETTINGS_TEXT,
    REFRESH_SETTINGS_TITLE,
    REMOVE_RESOURCE_TEXT,
    resourceLookOf,
    settingsPollIntervalMs,
    settingsToolbarLookOf,
} from "../model/settingsLooks";
import {SettingsResources} from "../model/settingsResources";

const NO_FIELDS_TEXT = "No fields";
const LIVE_CLASS = "live";
const NO_ENTITIES: readonly Entity[] = [];

type IntervalHandle = ReturnType<typeof setInterval>;

function settingsActionButton(button: HTMLButtonElement, action: SettingsAction): HTMLButtonElement {
    button.setAttribute(SETTINGS_ACTION_HOOK, action);
    return button;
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
            text: REMOVE_RESOURCE_TEXT,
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
        this.showMode(mode);
        for (const [key, editor] of this.editors) {
            const value = details.fields[key];
            if (value !== undefined) editor.show([value]);
        }
    }

    public showMode(mode: EditorMode): void {
        const look = resourceLookOf(this.description.typeName, this.dataAssetPath, mode);
        this.source.textContent = look.source;
        this.source.title = look.sourceTitle;
        this.badge.textContent = look.badge;
        this.badge.title = look.badgeTitle;
        this.badge.classList.toggle(LIVE_CLASS, look.live);
        this.removeButton.disabled = !look.removable;
        this.removeButton.title = look.removeTitle;
    }

    public showEntityChoices(): void {
        for (const editor of this.editors.values()) editor.showEntityChoices();
    }
}

export class SettingsView {
    public readonly document: Document;
    public readonly fieldServices: FieldEditorServices;
    private readonly resources: SettingsResources;
    private readonly note: HTMLElement;
    private readonly addButton: HTMLButtonElement;
    private readonly resourceList: HTMLElement;
    private readonly resourcesEmpty: HTMLElement;
    private readonly refresher = new CoalescedRefresh(() => this.refresh());
    private resourceViews = new Map<string, ResourceView>();
    private visible = false;
    private timer: IntervalHandle | undefined;
    private schemasStale = false;

    public constructor(container: HTMLElement, private readonly workspace: EditorWorkspace, rotations: RotationEulerCache) {
        const document = container.ownerDocument;
        this.document = document;
        this.resources = new SettingsResources(workspace);
        this.fieldServices = workspaceFieldServices(workspace, rotations);
        const toolbar = createElement(document, "div", "settings-toolbar");
        this.note = createElement(document, "span", "settings-note");
        this.addButton = settingsActionButton(createButton(document, {className: "", text: ADD_RESOURCE_TEXT, title: "", onClick: () => this.chooseResourceToAdd()}), "add");
        const refreshButton = settingsActionButton(createButton(document, {className: "", text: REFRESH_SETTINGS_TEXT, title: REFRESH_SETTINGS_TITLE, onClick: () => this.refresher.trigger()}), "refresh");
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
        return this.resources.setField(typeName, key, value, coalesceKey);
    }

    public async removeResource(typeName: string): Promise<void> {
        if (await this.resources.remove(typeName)) this.refresher.trigger();
    }

    private async addResource(typeName: string): Promise<void> {
        if (await this.resources.add(typeName)) this.refresher.trigger();
    }

    private chooseResourceToAdd(): void {
        showChoicePopup(this.document, this.addButton, {
            ariaLabel: ADD_RESOURCE_TEXT,
            searchPlaceholder: ADD_RESOURCE_SEARCH_PLACEHOLDER,
            emptyText: NO_ADDABLE_RESOURCES_TEXT,
            loadChoices: async () => (await this.resources.addableTypeNames()).map((typeName): Choice<string> => ({label: typeName, value: typeName, key: typeName})),
            choose: typeName => void this.addResource(typeName),
        });
    }

    private stateChanged(): void {
        const change = this.resources.followState();
        if (change.modeChanged) {
            const mode = this.workspace.mode;
            const look = settingsToolbarLookOf(mode);
            this.note.textContent = look.note;
            this.addButton.disabled = !look.addEnabled;
            this.addButton.title = look.addTitle;
            for (const view of this.resourceViews.values()) view.showMode(mode);
            this.restartPolling();
        }
        if (change.refresh) this.refresher.trigger();
    }

    private restartPolling(): void {
        if (this.timer !== undefined) clearInterval(this.timer);
        this.timer = undefined;
        if (!this.visible) return;
        this.timer = setInterval(() => this.refresher.trigger(), settingsPollIntervalMs(this.workspace.mode));
    }

    private async refresh(): Promise<void> {
        if (!this.visible) return;
        const details = await this.resources.read();
        if (details !== undefined) this.showResources(details);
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
