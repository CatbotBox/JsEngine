import type {EditorSystemDetails, EditorSystemQuery} from "../editorProtocol";
import {ACCESS_NOT_RECORDED_TEXT, componentAccessTitle} from "../model/entitySystemsPanel";
import type {ChipAccess} from "../model/entitySystemsPanel";
import {NO_QUERIES_TEXT, systemQueryLines, systemQueryTitle} from "../model/systemInspectorSummary";
import type {SystemQueryLine} from "../model/systemInspectorSummary";
import {createElement} from "./dom";

function chip(document: Document, typeName: string, access: ChipAccess): HTMLElement {
    const element = createElement(document, "span", `entity-system-component ${access}`, typeName);
    element.title = componentAccessTitle(typeName, access);
    return element;
}

function chipLine(document: Document, line: SystemQueryLine): HTMLElement {
    const element = createElement(document, "div", "system-query-line");
    const access = createElement(document, "div", "entity-system-access");
    access.append(...line.chips.map(each => chip(document, each.typeName, each.access)));
    element.append(createElement(document, "span", "system-query-label", line.label), access);
    return element;
}

function queryElement(document: Document, query: EditorSystemQuery, index: number): HTMLElement {
    const element = createElement(document, "div", "system-query");
    element.append(createElement(document, "div", "system-query-title", systemQueryTitle(index)), ...systemQueryLines(query).map(line => chipLine(document, line)));
    return element;
}

export function systemQueriesElement(document: Document, details: EditorSystemDetails): HTMLElement {
    const element = createElement(document, "div", "system-queries");
    if (details.queries.length === 0) {
        element.append(createElement(document, "p", "component-empty", NO_QUERIES_TEXT));
        return element;
    }
    element.append(...details.queries.map((query, index) => queryElement(document, query, index)));
    if (!details.accessRecorded) element.append(createElement(document, "span", "entity-system-note", ACCESS_NOT_RECORDED_TEXT));
    return element;
}
