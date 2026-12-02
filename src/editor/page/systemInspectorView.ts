import type {EditorSystemDetails, EditorSystemNode} from "../editorProtocol";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {averageMsText, directChildNames, systemKindText, systemStateText} from "../model/systemTree";
import {SYSTEM_INSPECTOR_HOOK, SYSTEM_LINK_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";
import {systemQueriesElement} from "./systemQueriesView";

const LOADING_TEXT = "Loading…";
const NONE_TEXT = "none";
const RUNNING_STATE_TEXT = "running";
const NO_CHILDREN: readonly string[] = [];

export class SystemInspectorView {
    public readonly element: HTMLElement;
    private shownText: string | undefined;

    public constructor(private readonly document: Document, private readonly workspace: EditorWorkspace) {
        this.element = createElement(document, "div", "system-inspector");
        this.element.setAttribute(SYSTEM_INSPECTOR_HOOK, "");
    }

    public show(name: string, details: EditorSystemDetails | undefined, tree: readonly EditorSystemNode[] | undefined): void {
        const children = details?.isGroup === true ? directChildNames(tree ?? [], details.name) : NO_CHILDREN;
        const text = JSON.stringify([name, details ?? null, children]);
        if (text === this.shownText) return;
        this.shownText = text;
        this.element.setAttribute(SYSTEM_INSPECTOR_HOOK, name);
        if (details === undefined) {
            this.element.replaceChildren(this.header(name), createElement(this.document, "p", "component-empty", LOADING_TEXT));
            return;
        }
        this.element.replaceChildren(this.header(name, details), this.summary(details));
        if (details.isGroup) this.element.append(this.section("Children", this.links(children)));
        if (!details.isGroup || details.queries.length > 0) this.element.append(this.section("Queries", systemQueriesElement(this.document, details)));
    }

    private header(name: string, details?: EditorSystemDetails): HTMLElement {
        const header = createElement(this.document, "header", "system-inspector-header");
        header.append(createElement(this.document, "span", "system-inspector-name", name));
        if (details === undefined) return header;
        const kindText = systemKindText(details);
        header.append(details.rerunOf === undefined ? createElement(this.document, "span", "system-inspector-kind", kindText) : this.link(details.rerunOf, kindText));
        return header;
    }

    private summary(details: EditorSystemDetails): HTMLElement {
        const summary = createElement(this.document, "div", "system-inspector-summary");
        const state = systemStateText(details);
        const stateElement = createElement(this.document, "span", state === RUNNING_STATE_TEXT ? "system-inspector-state running" : "system-inspector-state", state);
        summary.append(
            this.row("State", stateElement),
            this.row("Average", createElement(this.document, "span", "system-inspector-timing", averageMsText(details.averageMs))),
            this.row("Group", this.links(details.groupPath)),
            this.row("After", this.links(details.updateAfter)),
            this.row("Before", this.links(details.updateBefore)),
        );
        return summary;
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
        if (names.length === 0) list.append(createElement(this.document, "span", "system-links-empty", NONE_TEXT));
        else list.append(...names.map(name => this.link(name, name)));
        return list;
    }

    private link(name: string, text: string): HTMLElement {
        const link = createElement(this.document, "button", "system-link", text);
        link.type = "button";
        link.title = `Select ${name}`;
        link.setAttribute(SYSTEM_LINK_HOOK, name);
        link.addEventListener("click", () => this.workspace.selectSystem(name));
        return link;
    }
}
