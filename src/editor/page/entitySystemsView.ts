import type {Entity} from "../../engine/core";
import type {EditorEntitySystem, EntitySystemsResult} from "../editorProtocol";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {entityLabel} from "../model/fieldValueText";
import {ENTITY_SYSTEM_HOOK} from "../project/editorUiHooks";
import {createElement, isDomElement} from "./dom";
import {createEntitySystemRow, showEntitySystemRowSelected} from "./entitySystemRow";

const SELECT_ONE_TEXT = "Select one entity to see the systems whose queries match it.";
const LOADING_TEXT = "Loading…";
const NO_SYSTEMS_TEXT = "No system queries match this entity.";
const SINGLE_SELECTION = 1;
const ONE_SYSTEM = 1;
const NO_SYSTEMS: readonly EditorEntitySystem[] = [];

export function entitySystemsHeading(systemCount: number, entityText: string): string {
    return `${systemCount} ${systemCount === ONE_SYSTEM ? "system matches" : "systems match"} ${entityText}`;
}

export class EntitySystemsView {
    private readonly placeholder: HTMLElement;
    private readonly heading: HTMLElement;
    private readonly list: HTMLElement;
    private rows = new Map<string, HTMLElement>();
    private shownText: string | undefined;

    public constructor(container: HTMLElement, private readonly workspace: EditorWorkspace) {
        const document = container.ownerDocument;
        this.placeholder = createElement(document, "p", "panel-placeholder", SELECT_ONE_TEXT);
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
        const entity = this.singleSelectedEntity();
        const result = entity === undefined ? undefined : this.resultFor(entity);
        this.placeholder.textContent = entity === undefined ? SELECT_ONE_TEXT : result === undefined ? LOADING_TEXT : NO_SYSTEMS_TEXT;
        this.placeholder.hidden = result !== undefined && result.systems.length > 0;
        this.heading.hidden = entity === undefined || result === undefined;
        if (entity !== undefined && result !== undefined) {
            this.heading.textContent = entitySystemsHeading(result.systems.length, entityLabel(entity, this.workspace.summaryOf(entity)?.name ?? null));
        }
        this.showRows(result?.systems ?? NO_SYSTEMS);
    }

    private singleSelectedEntity(): Entity | undefined {
        const {selection} = this.workspace;
        return selection.length === SINGLE_SELECTION ? selection[0] : undefined;
    }

    private resultFor(entity: Entity): EntitySystemsResult | undefined {
        const {details, systems} = this.workspace.selectionDetails;
        return details.length === SINGLE_SELECTION && details[0].entity === entity ? systems : undefined;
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
