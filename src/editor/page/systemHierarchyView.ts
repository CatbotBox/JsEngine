import type {EditorWorkspace} from "../model/editorWorkspace";
import {enclosingGroupNames, SYSTEMS_LOADING_TEXT, systemTreePlaceholderText, systemTreeRows} from "../model/systemTree";
import {SYSTEM_RERUN_LINK_HOOK, SYSTEM_ROW_HOOK, SYSTEM_TOGGLE_HOOK} from "../project/editorUiHooks";
import {createElement, isDomElement, replaceChildrenInPlace} from "./dom";
import {createSystemRow, showSystemRowSelected, showSystemRowState, systemRowStructureKey} from "./systemHierarchyRow";
import type {SystemRowParts} from "./systemHierarchyRow";

interface ShownRow {
    readonly key: string;
    readonly parts: SystemRowParts;
}

const NO_TEXT = "";

function hookSelector(hook: string): string {
    return `[${hook}]`;
}

export class SystemHierarchyView {
    private readonly placeholder: HTMLElement;
    private readonly list: HTMLElement;
    private readonly collapsed = new Set<string>();
    private rows = new Map<string, ShownRow>();
    private revealedName: string | undefined;

    public constructor(container: HTMLElement, private readonly workspace: EditorWorkspace) {
        const document = container.ownerDocument;
        this.placeholder = createElement(document, "p", "panel-placeholder", SYSTEMS_LOADING_TEXT);
        this.list = createElement(document, "div", "system-hierarchy-list");
        this.list.setAttribute("role", "tree");
        this.list.addEventListener("click", event => this.clicked(event.target));
        container.replaceChildren(this.placeholder, this.list);
        workspace.on("systems", () => this.render());
        workspace.on("selectedSystem", () => this.selectionChanged());
        this.render();
    }

    public setVisible(visible: boolean): void {
        this.workspace.systems.showTree(visible);
    }

    private render(): void {
        const tree = this.workspace.systems.tree;
        const placeholder = systemTreePlaceholderText(tree);
        this.placeholder.hidden = placeholder === undefined;
        this.placeholder.textContent = placeholder ?? NO_TEXT;
        const document = this.list.ownerDocument;
        const selected = this.workspace.selectedSystem;
        const shown = new Map<string, ShownRow>();
        const elements = systemTreeRows(tree ?? [], this.collapsed).map(row => {
            const key = systemRowStructureKey(row);
            const cached = this.rows.get(row.node.name);
            const kept = cached !== undefined && cached.key === key ? cached : {key, parts: createSystemRow(document, row)};
            showSystemRowState(kept.parts, row.node);
            showSystemRowSelected(kept.parts, row.node.name === selected);
            shown.set(row.node.name, kept);
            return kept.parts.element;
        });
        this.rows = shown;
        replaceChildrenInPlace(this.list, elements);
    }

    private selectionChanged(): void {
        const name = this.workspace.selectedSystem;
        for (const [rowName, row] of this.rows) showSystemRowSelected(row.parts, rowName === name);
        if (name === this.revealedName) return;
        this.revealedName = name;
        if (name !== undefined) this.reveal(name);
    }

    private reveal(name: string): void {
        const opened = enclosingGroupNames(this.workspace.systems.tree ?? [], name).filter(group => this.collapsed.delete(group));
        if (opened.length > 0) this.render();
        this.rows.get(name)?.parts.element.scrollIntoView({block: "nearest"});
    }

    private clicked(target: EventTarget | null): void {
        if (!isDomElement(target)) return;
        const name = target.closest(hookSelector(SYSTEM_ROW_HOOK))?.getAttribute(SYSTEM_ROW_HOOK);
        if (name === undefined || name === null) return;
        if (target.closest(hookSelector(SYSTEM_TOGGLE_HOOK)) !== null) {
            this.toggle(name);
            return;
        }
        const rerunGroup = target.closest(hookSelector(SYSTEM_RERUN_LINK_HOOK))?.getAttribute(SYSTEM_RERUN_LINK_HOOK);
        if (rerunGroup === undefined || rerunGroup === null) {
            this.workspace.selectSystem(name);
            return;
        }
        this.workspace.selectSystem(rerunGroup);
        this.reveal(rerunGroup);
    }

    private toggle(groupName: string): void {
        if (!this.collapsed.delete(groupName)) this.collapsed.add(groupName);
        this.render();
    }
}
