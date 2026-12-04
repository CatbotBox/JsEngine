import type {Entity} from "../../engine/core";
import type {EditorFieldDescription, EditorResourceDescription} from "../editorProtocol";
import type {DataAssetDraft} from "../model/dataAssetDrafts";
import {DataAssetsPanel} from "../model/dataAssetsPanel";
import {
    dataAssetDetailsOf,
    dataAssetGroupsOf,
    dataAssetsEmptyText,
    dataAssetsToolbarOf,
    REFRESH_DATA_ASSETS_TEXT,
    REFRESH_DATA_ASSETS_TITLE,
    REVERT_DATA_ASSET_TEXT,
    REVERT_DATA_ASSET_TITLE,
    SAVE_DATA_ASSET_TEXT,
    SAVE_DATA_ASSET_TITLE,
} from "../model/dataAssetsPanelView";
import type {DataAssetItemView} from "../model/dataAssetsPanelView";
import {enumNameSuggestionsOf, schemaTypeContextOf} from "../model/schemaAuthoring";
import {SchemaSection} from "./schemaSection";
import {createButton, createElement, isDomNode, isFocusWithin} from "./dom";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {fieldLabelElement} from "./fieldEditorBase";
import type {FieldEditor, FieldEditorServices} from "./fieldEditorBase";
import {workspaceFieldServices} from "./fieldEditorServices";
import {createFieldEditor} from "./fieldEditors";
import type {RotationEulerCache} from "../model/rotationEulerCache";
import {DATA_ASSET_DIRTY_HOOK, DATA_ASSET_FIELDS_HOOK, DATA_ASSET_HOOK, DATA_ASSETS_ACTION_HOOK} from "../project/editorUiHooks";
import type {DataAssetsAction} from "../project/editorUiHooks";

const NO_FIELDS_TEXT = "No fields";
const NO_ENTITIES: readonly Entity[] = [];
const SELECTED_CLASS = "selected";
const DIRTY_CLASS = "dirty";
const UNREGISTERED_CLASS = "unregistered";

interface OpenedEditors {
    readonly path: string;
    readonly description: EditorResourceDescription;
    readonly editableKeys: string;
    readonly editors: ReadonlyMap<string, FieldEditor>;
}

function dataAssetsActionButton(button: HTMLButtonElement, action: DataAssetsAction): HTMLButtonElement {
    button.setAttribute(DATA_ASSETS_ACTION_HOOK, action);
    return button;
}

export class DataAssetsView {
    private readonly document: Document;
    private readonly list: HTMLElement;
    private readonly details: HTMLElement;
    private readonly note: HTMLElement;
    private readonly saveButton: HTMLButtonElement;
    private readonly revertButton: HTMLButtonElement;
    private readonly fieldServices: FieldEditorServices;
    private readonly schemaSection: SchemaSection;
    private readonly panel: DataAssetsPanel;
    private opened: OpenedEditors | undefined;

    public constructor(private readonly container: HTMLElement, workspace: EditorWorkspace, rotations: RotationEulerCache) {
        const document = container.ownerDocument;
        this.document = document;
        this.fieldServices = workspaceFieldServices(workspace, rotations);
        const toolbar = createElement(document, "div", "data-assets-toolbar");
        this.note = createElement(document, "span", "data-assets-note");
        this.saveButton = dataAssetsActionButton(createButton(document, {className: "", text: SAVE_DATA_ASSET_TEXT, title: SAVE_DATA_ASSET_TITLE, onClick: () => void this.save()}), "save");
        this.revertButton = dataAssetsActionButton(createButton(document, {className: "", text: REVERT_DATA_ASSET_TEXT, title: REVERT_DATA_ASSET_TITLE, onClick: () => void this.panel.revert()}), "revert");
        toolbar.append(this.note, this.saveButton, this.revertButton, dataAssetsActionButton(createButton(document, {
            className: "",
            text: REFRESH_DATA_ASSETS_TEXT,
            title: REFRESH_DATA_ASSETS_TITLE,
            onClick: () => this.panel.refresh(),
        }), "refresh"));
        const body = createElement(document, "div", "data-assets-body");
        this.list = createElement(document, "div", "data-assets-list");
        this.list.setAttribute("role", "listbox");
        this.details = createElement(document, "div", "data-assets-details");
        body.append(this.list, this.details);
        container.replaceChildren(toolbar, body);
        this.panel = new DataAssetsPanel(workspace, {editing: () => isFocusWithin(this.details)});
        this.schemaSection = new SchemaSection(document, {
            page: document,
            typeContext: types => schemaTypeContextOf(workspace, types),
            enumNameSuggestions: types => enumNameSuggestionsOf(workspace, types),
            apply: (label, edit) => this.panel.editSchema(label, edit),
        });
        this.panel.onChange(change => {
            if (change === "all") this.render();
            else this.renderListAndToolbar();
        });
        this.details.addEventListener("focusout", event => {
            if (!(isDomNode(event.relatedTarget) && this.details.contains(event.relatedTarget))) this.panel.applyPendingSchemas();
        });
        this.render();
    }

    public get dirty(): boolean {
        return this.panel.dirty;
    }

    public onDirtyChanged(listener: () => void): () => void {
        return this.panel.onDirtyChanged(listener);
    }

    public rebind(): void {
        this.panel.rebind();
    }

    public setVisible(visible: boolean): void {
        this.panel.setVisible(visible);
    }

    public hasFocus(): boolean {
        const active = this.container.ownerDocument.activeElement;
        return active !== null && this.container.contains(active);
    }

    public open(path: string): Promise<void> {
        return this.panel.open(path);
    }

    public save(): Promise<void> {
        return this.panel.save();
    }

    private render(): void {
        this.renderListAndToolbar();
        this.renderDetails();
    }

    private renderListAndToolbar(): void {
        this.renderList();
        const toolbar = dataAssetsToolbarOf(this.panel);
        this.saveButton.disabled = !toolbar.saveEnabled;
        this.revertButton.disabled = !toolbar.revertEnabled;
        this.note.textContent = toolbar.note;
        this.note.title = this.panel.selectedPath ?? "";
    }

    private renderList(): void {
        const document = this.document;
        const groups = dataAssetGroupsOf(this.panel);
        if (groups.length === 0) {
            this.list.replaceChildren(createElement(document, "p", "data-assets-empty", dataAssetsEmptyText(this.panel)));
            return;
        }
        const children: HTMLElement[] = [];
        for (const group of groups) {
            const heading = createElement(document, "h3", "data-assets-type", group.label);
            heading.classList.toggle(UNREGISTERED_CLASS, group.unregisteredTitle !== undefined);
            if (group.unregisteredTitle !== undefined) heading.title = group.unregisteredTitle;
            children.push(heading);
            for (const item of group.items) children.push(this.listItem(item));
        }
        this.list.replaceChildren(...children);
    }

    private listItem(shown: DataAssetItemView): HTMLElement {
        const document = this.document;
        const item = createElement(document, "button", "data-assets-item");
        item.type = "button";
        item.setAttribute("role", "option");
        item.classList.toggle(SELECTED_CLASS, shown.selected);
        item.classList.toggle(DIRTY_CLASS, shown.dirty);
        item.setAttribute("aria-selected", String(shown.selected));
        item.setAttribute(DATA_ASSET_HOOK, shown.path);
        if (shown.dirty) item.setAttribute(DATA_ASSET_DIRTY_HOOK, "");
        item.title = shown.path;
        item.append(createElement(document, "span", "data-assets-item-name", shown.name));
        if (shown.folder.length > 0) item.append(createElement(document, "span", "data-assets-item-folder", shown.folder));
        item.addEventListener("click", () => void this.panel.open(shown.path));
        return item;
    }

    private renderDetails(): void {
        const document = this.document;
        const shown = dataAssetDetailsOf(this.panel);
        if (shown.kind === "message") {
            this.opened = undefined;
            this.details.replaceChildren(createElement(document, "p", shown.warning ? "data-assets-warning" : "data-assets-empty", shown.text));
            return;
        }
        this.schemaSection.show(shown.draft, shown.draft.fields);
        if (shown.kind === "unregistered") {
            this.opened = undefined;
            this.details.replaceChildren(this.header(shown.draft), createElement(document, "p", "data-assets-warning", shown.text), this.schemaSection.element);
            return;
        }
        const {draft, description, editable, editableKey} = shown;
        const opened = this.opened;
        if (opened === undefined || opened.path !== draft.path || opened.description !== description || opened.editableKeys !== editableKey) this.buildEditors(draft, description, editable, editableKey);
        for (const [key, editor] of this.opened!.editors) {
            const value = draft.fields[key];
            if (value !== undefined) editor.show([value]);
        }
        this.details.querySelector(".data-assets-warnings")?.replaceChildren(...shown.warnings.map(text => createElement(document, "p", "data-assets-warning", text)));
    }

    private header(draft: DataAssetDraft): HTMLElement {
        const document = this.document;
        const header = createElement(document, "header", "data-assets-header");
        header.append(createElement(document, "span", "data-assets-header-type", draft.type), createElement(document, "span", "data-assets-header-path", draft.path));
        return header;
    }

    private buildEditors(draft: DataAssetDraft, description: EditorResourceDescription, editable: readonly EditorFieldDescription[], editableKeys: string): void {
        const document = this.document;
        const path = draft.path;
        const fields = createElement(document, "div", "data-assets-fields");
        fields.setAttribute("aria-label", `${draft.type} fields in ${path}`);
        fields.setAttribute(DATA_ASSET_FIELDS_HOOK, path);
        if (editable.length === 0) fields.append(createElement(document, "p", "component-empty", NO_FIELDS_TEXT));
        const editors = new Map<string, FieldEditor>();
        for (const field of editable) {
            const label = fieldLabelElement(document, field.key, field);
            const editor = createFieldEditor(document, {
                typeName: draft.type,
                field,
                entities: NO_ENTITIES,
                label,
                services: this.fieldServices,
                commit: async (_before, after) => {
                    const value = after[0];
                    return value !== undefined && this.panel.editField(path, field.key, value) ? [value] : undefined;
                },
            });
            const row = createElement(document, "div", "field-row");
            row.append(label, editor.element);
            fields.append(row);
            editors.set(field.key, editor);
        }
        this.details.replaceChildren(this.header(draft), createElement(document, "div", "data-assets-warnings"), this.schemaSection.element, fields);
        this.opened = {path, description, editableKeys, editors};
    }
}
