import type {DataAssetHeader} from "../../engine/scene/dataAssetSchemaDocument";
import type {SceneJsonObject} from "../../engine/scene";
import {schemaDocumentOf} from "../model/schemaDocuments";
import {SchemaKeyFlows} from "../model/schemaKeyFlows";
import type {SchemaAuthoringServices} from "../model/schemaKeyFlows";
import {schemaRowsOf, typesEntriesOf} from "../model/schemaRows";
import type {SchemaRow} from "../model/schemaRows";
import {SCHEMA_ROOT, schemaKeyPathText} from "../model/schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "../model/schemaStructs";
import {SchemaTypesFlows} from "../model/schemaTypesFlows";
import {SCHEMA_ACTION_HOOK, SCHEMA_KEY_HOOK} from "../project/editorUiHooks";
import type {SchemaAction} from "../project/editorUiHooks";
import {createButton, createElement} from "./dom";

const INDENT_REM_PER_DEPTH = 1;
const TOP_DEPTH = 0;
const NO_TYPES_TEXT = "No shared types";
const NO_KEYS_TEXT = "No keys yet";

export class SchemaSection {
    public readonly element: HTMLElement;
    private readonly keys: SchemaKeyFlows;
    private readonly types: SchemaTypesFlows;
    private shownSchema: SceneJsonObject | undefined;
    private shownTypes: SceneJsonObject | undefined;

    public constructor(private readonly page: Document, services: SchemaAuthoringServices) {
        this.element = createElement(page, "section", "schema-section");
        this.keys = new SchemaKeyFlows(services);
        this.types = new SchemaTypesFlows(services, this.keys);
    }

    public show(header: DataAssetHeader, fields: SceneJsonObject): void {
        const document = schemaDocumentOf(header, fields);
        this.element.hidden = document === undefined;
        if (header.schema === this.shownSchema && header.types === this.shownTypes) return;
        this.shownSchema = header.schema;
        this.shownTypes = header.types;
        this.element.replaceChildren(...(document === undefined ? [] : this.sections(document)));
    }

    private sections(document: SchemaDocument): HTMLElement[] {
        const page = this.page;
        const rows = schemaRowsOf(document);
        const entries = typesEntriesOf(document);
        const schemaHeading = this.heading("Schema", this.button("addKey", "schema", "Add Key", "Add a key to the schema", () => this.keys.addKey(document, SCHEMA_ROOT)));
        const typesHeading = this.heading("Types", this.button("addType", "types", "Add Type", "Add a shared struct or enum to types", () => this.types.addEntry(document)));
        const typeRows = entries.flatMap(entry => {
            const remove = this.button("removeType", `types.${entry.name}`, "Remove", `Remove ${entry.name} from types`, () => this.types.removeEntry(entry.name));
            const add = entry.members === undefined ? [] : [this.addMemberButton(document, entry.members)];
            return [this.line(`types.${entry.name}`, entry.name, entry.label, TOP_DEPTH, [...add, remove]), ...entry.rows.map(row => this.keyLine(document, row))];
        });
        return [
            schemaHeading,
            ...(rows.length === 0 ? [createElement(page, "p", "data-assets-empty", NO_KEYS_TEXT)] : rows.map(row => this.keyLine(document, row))),
            typesHeading,
            ...(typeRows.length === 0 ? [createElement(page, "p", "data-assets-empty", NO_TYPES_TEXT)] : typeRows),
        ];
    }

    private heading(text: string, action: HTMLButtonElement): HTMLElement {
        const heading = createElement(this.page, "div", "schema-heading");
        heading.append(createElement(this.page, "h3", "settings-section-title", text), action);
        return heading;
    }

    private keyLine(document: SchemaDocument, row: SchemaRow): HTMLElement {
        const actions = [
            this.button("renameKey", row.keyPath, "Rename", `Rename ${row.keyPath}`, () => this.keys.renameKey(document, row)),
            this.button("retypeKey", row.keyPath, "Type", `Change the type of ${row.keyPath}`, () => this.keys.retypeKey(document, row)),
            this.button("removeKey", row.keyPath, "Remove", `Remove ${row.keyPath} and its values`, () => this.keys.removeKey(row)),
        ];
        if (row.members !== undefined) actions.unshift(this.addMemberButton(document, row.members));
        return this.line(row.keyPath, row.key, row.label, row.depth, actions);
    }

    private addMemberButton(document: SchemaDocument, members: SchemaStructPath): HTMLButtonElement {
        const path = schemaKeyPathText(members);
        return this.button("addKey", path, "Add Key", `Add a key to ${path}`, () => this.keys.addKey(document, members));
    }

    private line(keyPath: string, name: string, label: string, depth: number, actions: readonly HTMLButtonElement[]): HTMLElement {
        const line = createElement(this.page, "div", "schema-row");
        line.setAttribute(SCHEMA_KEY_HOOK, keyPath);
        line.style.paddingLeft = `${depth * INDENT_REM_PER_DEPTH}rem`;
        line.append(createElement(this.page, "span", "schema-key", name), createElement(this.page, "span", "schema-type", label), ...actions);
        return line;
    }

    private button(action: SchemaAction, keyPath: string, text: string, title: string, run: () => Promise<void>): HTMLButtonElement {
        const button = createButton(this.page, {className: "", text, title, onClick: () => void run()});
        button.setAttribute(SCHEMA_ACTION_HOOK, action);
        button.setAttribute(SCHEMA_KEY_HOOK, keyPath);
        return button;
    }
}
