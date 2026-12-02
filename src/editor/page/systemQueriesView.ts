import type {EditorComponentAccess, EditorSystemDetails, EditorSystemQuery} from "../editorProtocol";
import {createElement} from "./dom";
import {ACCESS_NOT_RECORDED_TEXT} from "./entitySystemRow";

type ChipAccess = EditorComponentAccess | "excluded";

const NO_QUERIES_TEXT = "No queries.";
const FIRST_QUERY_NUMBER = 1;

function chip(document: Document, typeName: string, access: ChipAccess): HTMLElement {
    const element = createElement(document, "span", `entity-system-component ${access}`, typeName);
    element.title = `${typeName}: ${access}`;
    return element;
}

function chipLine(document: Document, label: string, chips: readonly HTMLElement[]): HTMLElement | undefined {
    if (chips.length === 0) return undefined;
    const line = createElement(document, "div", "system-query-line");
    const access = createElement(document, "div", "entity-system-access");
    access.append(...chips);
    line.append(createElement(document, "span", "system-query-label", label), access);
    return line;
}

function queryElement(document: Document, query: EditorSystemQuery, index: number): HTMLElement {
    const element = createElement(document, "div", "system-query");
    element.append(createElement(document, "div", "system-query-title", `Query ${index + FIRST_QUERY_NUMBER}`));
    const lines = [
        chipLine(document, "requires", query.required.map(name => chip(document, name, "required"))),
        chipLine(document, "excludes", query.excluded.map(name => chip(document, name, "excluded"))),
        ...query.streams.map(stream => chipLine(document, "stream", [
            ...stream.write.map(name => chip(document, name, "write")),
            ...stream.read.map(name => chip(document, name, "read")),
            ...stream.optional.map(name => chip(document, name, "optional")),
        ])),
    ];
    element.append(...lines.filter((line): line is HTMLElement => line !== undefined));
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
