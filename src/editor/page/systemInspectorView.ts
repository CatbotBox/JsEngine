import type {EditorSystemDetails, EditorSystemNode} from "../editorProtocol";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {selectSystemTitle} from "../model/entitySystemsPanel";
import {
    CHILDREN_SECTION_TITLE, NO_LINKED_SYSTEMS_TEXT, QUERIES_SECTION_TITLE, SYSTEM_DETAILS_LOADING_TEXT, systemInspectorKey, systemInspectorSummary,
} from "../model/systemInspectorSummary";
import type {SystemInspectorSummary, SystemSummaryRow} from "../model/systemInspectorSummary";
import {SYSTEM_INSPECTOR_HOOK, SYSTEM_LINK_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";
import {systemQueriesElement} from "./systemQueriesView";

export class SystemInspectorView {
    public readonly element: HTMLElement;
    private shownText: string | undefined;

    public constructor(private readonly document: Document, private readonly workspace: EditorWorkspace) {
        this.element = createElement(document, "div", "system-inspector");
        this.element.setAttribute(SYSTEM_INSPECTOR_HOOK, "");
    }

    public show(name: string, details: EditorSystemDetails | undefined, tree: readonly EditorSystemNode[] | undefined): void {
        const text = systemInspectorKey(name, details, tree);
        if (text === this.shownText) return;
        this.shownText = text;
        this.element.setAttribute(SYSTEM_INSPECTOR_HOOK, name);
        if (details === undefined) {
            this.element.replaceChildren(this.header(name), createElement(this.document, "p", "component-empty", SYSTEM_DETAILS_LOADING_TEXT));
            return;
        }
        const summary = systemInspectorSummary(details, tree);
        this.element.replaceChildren(this.header(name, summary), this.summary(summary));
        if (summary.childrenOrNone !== undefined) this.element.append(this.section(CHILDREN_SECTION_TITLE, this.links(summary.childrenOrNone)));
        if (summary.showsQueries) this.element.append(this.section(QUERIES_SECTION_TITLE, systemQueriesElement(this.document, details)));
    }

    private header(name: string, summary?: SystemInspectorSummary): HTMLElement {
        const header = createElement(this.document, "header", "system-inspector-header");
        header.append(createElement(this.document, "span", "system-inspector-name", name));
        if (summary === undefined) return header;
        const kindLink = summary.kindLinkOrNone;
        header.append(kindLink === undefined ? createElement(this.document, "span", "system-inspector-kind", summary.kindText) : this.link(kindLink, summary.kindText));
        return header;
    }

    private summary(summary: SystemInspectorSummary): HTMLElement {
        const element = createElement(this.document, "div", "system-inspector-summary");
        element.append(...summary.rows.map(row => this.row(row.label, this.value(row))));
        return element;
    }

    private value(row: SystemSummaryRow): HTMLElement {
        switch (row.kind) {
            case "state":
                return createElement(this.document, "span", row.running ? "system-inspector-state running" : "system-inspector-state", row.text);
            case "timing":
                return createElement(this.document, "span", "system-inspector-timing", row.text);
            case "links":
                return this.links(row.names);
        }
    }

    private row(label: string, value: HTMLElement): HTMLElement {
        const row = createElement(this.document, "div", "system-inspector-row");
        row.append(createElement(this.document, "span", "system-inspector-label", label), value);
        return row;
    }

    private section(title: string, body: HTMLElement): HTMLElement {
        const section = createElement(this.document, "section", "system-inspector-section");
        section.append(createElement(this.document, "div", "system-inspector-section-title", title), body);
        return section;
    }

    private links(names: readonly string[]): HTMLElement {
        const list = createElement(this.document, "span", "system-links");
        if (names.length === 0) list.append(createElement(this.document, "span", "system-links-empty", NO_LINKED_SYSTEMS_TEXT));
        else list.append(...names.map(name => this.link(name, name)));
        return list;
    }

    private link(name: string, text: string): HTMLElement {
        const link = createElement(this.document, "button", "system-link", text);
        link.type = "button";
        link.title = selectSystemTitle(name);
        link.setAttribute(SYSTEM_LINK_HOOK, name);
        link.addEventListener("click", () => this.workspace.selectSystem(name));
        return link;
    }
}
