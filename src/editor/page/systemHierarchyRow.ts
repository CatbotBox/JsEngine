import type {EditorSystemNode} from "../editorProtocol";
import {averageMsText, rerunLabelText, rerunTitleText, systemStateText} from "../model/systemTree";
import type {SystemTreeRow} from "../model/systemTree";
import {SYSTEM_RERUN_LINK_HOOK, SYSTEM_ROW_HOOK, SYSTEM_TOGGLE_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";

export interface SystemRowParts {
    readonly element: HTMLElement;
    readonly state: HTMLElement;
    readonly timing: HTMLElement;
}

const INDENT_PX_PER_LEVEL = 14;
const BASE_INDENT_PX = 4;
const MAX_INDENTED_DEPTH = 24;
const ARIA_LEVEL_OFFSET = 1;
const SELECTED_CLASS = "selected";
const INACTIVE_CLASS = "inactive";
const RUNNING_STATE_TEXT = "running";

function indentPx(depth: number): string {
    return `${BASE_INDENT_PX + Math.min(depth, MAX_INDENTED_DEPTH) * INDENT_PX_PER_LEVEL}px`;
}

function arrowClassOf(row: SystemTreeRow): string {
    if (!row.hasChildren) return "tree-arrow leaf";
    return row.collapsed ? "tree-arrow" : "tree-arrow expanded";
}

export function systemRowStructureKey(row: SystemTreeRow): string {
    const {node} = row;
    return JSON.stringify([node.depth, node.isGroup, node.rerunOf ?? null, row.hasChildren, row.collapsed]);
}

function labelOf(document: Document, node: EditorSystemNode): HTMLElement {
    if (node.rerunOf === undefined) return createElement(document, "span", "tree-label", node.name);
    const link = createElement(document, "span", "tree-label system-rerun-link", rerunLabelText(node.rerunOf));
    link.title = rerunTitleText(node.rerunOf);
    link.setAttribute(SYSTEM_RERUN_LINK_HOOK, node.rerunOf);
    return link;
}

export function createSystemRow(document: Document, row: SystemTreeRow): SystemRowParts {
    const {node} = row;
    const element = createElement(document, "div", node.isGroup ? "tree-row system-row group" : "tree-row system-row");
    element.classList.toggle("rerun", node.rerunOf !== undefined);
    element.setAttribute(SYSTEM_ROW_HOOK, node.name);
    element.setAttribute("role", "treeitem");
    element.setAttribute("aria-level", String(node.depth + ARIA_LEVEL_OFFSET));
    if (row.hasChildren) element.setAttribute("aria-expanded", String(!row.collapsed));
    element.title = node.name;
    element.style.paddingLeft = indentPx(node.depth);
    const arrow = createElement(document, "span", arrowClassOf(row));
    if (row.hasChildren) arrow.setAttribute(SYSTEM_TOGGLE_HOOK, node.name);
    const state = createElement(document, "span", "system-row-state");
    const timing = createElement(document, "span", "system-row-timing");
    element.append(arrow, labelOf(document, node), state, timing);
    return {element, state, timing};
}

export function showSystemRowSelected(parts: SystemRowParts, selected: boolean): void {
    parts.element.classList.toggle(SELECTED_CLASS, selected);
    parts.element.setAttribute("aria-selected", String(selected));
}

export function showSystemRowState(parts: SystemRowParts, node: EditorSystemNode): void {
    const stateText = systemStateText(node);
    parts.element.classList.toggle(INACTIVE_CLASS, stateText !== RUNNING_STATE_TEXT);
    parts.state.textContent = stateText;
    parts.timing.textContent = averageMsText(node.averageMs);
}
