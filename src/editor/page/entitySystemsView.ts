import type {EditorEntitySystem} from "../editorProtocol";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {entitySystemsPlaceholderText, entitySystemsShownOf} from "../model/entitySystemsPanel";
import {ENTITY_SYSTEM_HOOK} from "../project/editorUiHooks";
import {createElement, isDomElement} from "./dom";
import {createEntitySystemRow, showEntitySystemRowSelected} from "./entitySystemRow";

const NO_SYSTEMS: readonly EditorEntitySystem[] = [];
const NO_TEXT = "";

export class EntitySystemsView {
    private readonly placeholder: HTMLElement;
    private readonly heading: HTMLElement;
    private readonly list: HTMLElement;
    private rows = new Map<string, HTMLElement>();
    private shownText: string | undefined;

    public constructor(container: HTMLElement, private readonly workspace: EditorWorkspace) {
        const document = container.ownerDocument;
        this.placeholder = createElement(document, "p", "panel-placeholder");
        this.heading = createElement(document, "div", "entity-systems-heading");
        this.list = createElement(document, "div", "entity-systems-list");
        this.list.setAttribute("role", "listbox");
        this.list.addEventListener("click", event => this.clicked(event.target));
        container.replaceChildren(this.placeholder, this.heading, this.list);
        workspace.on("selection", () => this.render());
        workspace.on("details", () => this.render());
        workspace.on("entities", () => this.render());
        workspace.on("selectedSystem", () => this.showSelectedSystem());
        this.render();
    }

    public setVisible(visible: boolean): void {
        this.workspace.showEntitySystemsPanel(visible);
    }

    private render(): void {
        const shown = entitySystemsShownOf(this.workspace);
        const placeholder = entitySystemsPlaceholderText(shown);
        this.placeholder.textContent = placeholder ?? NO_TEXT;
        this.placeholder.hidden = placeholder === undefined;
        this.heading.hidden = shown.kind !== "shown";
        if (shown.kind === "shown") this.heading.textContent = shown.heading;
        this.showRows(shown.kind === "shown" ? shown.systems : NO_SYSTEMS);
    }

    private showRows(systems: readonly EditorEntitySystem[]): void {
        const text = JSON.stringify(systems);
        if (text !== this.shownText) {
            this.shownText = text;
            const document = this.list.ownerDocument;
            this.rows = new Map(systems.map(system => [system.name, createEntitySystemRow(document, system)]));
            this.list.replaceChildren(...this.rows.values());
        }
        this.showSelectedSystem();
    }

    private showSelectedSystem(): void {
        const selected = this.workspace.selectedSystem;
        for (const [name, row] of this.rows) showEntitySystemRowSelected(row, name === selected);
    }

    private clicked(target: EventTarget | null): void {
        if (!isDomElement(target)) return;
        const name = target.closest(`[${ENTITY_SYSTEM_HOOK}]`)?.getAttribute(ENTITY_SYSTEM_HOOK);
        if (name !== undefined && name !== null) this.workspace.selectSystem(name);
    }
}
