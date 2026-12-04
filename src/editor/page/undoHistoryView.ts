import {createButton, createElement} from "./dom";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {undoHistoryRows} from "../model/undoHistoryRows";
import {HISTORY_STATE_HOOK, HISTORY_STEP_HOOK} from "../project/editorUiHooks";

const ENTRY_CLASS = "undo-history-entry";
const CURRENT_CLASS = "current";
const UNDONE_CLASS = "undone";
const CURRENT_STEP = "step";

export class UndoHistoryView {
    private readonly list: HTMLElement;

    public constructor(container: HTMLElement, private readonly workspace: EditorWorkspace) {
        const document = container.ownerDocument;
        this.list = createElement(document, "div", "undo-history-list");
        this.list.setAttribute("role", "list");
        this.list.setAttribute("aria-label", "Undo history");
        container.replaceChildren(this.list);
        workspace.on("state", () => this.render());
        workspace.on("document", () => this.render());
        this.render();
    }

    private render(): void {
        const document = this.list.ownerDocument;
        this.list.replaceChildren(...undoHistoryRows(this.workspace.undo.history).map(({depth, label, state, title}) => {
            const current = state === "current";
            const classes = [ENTRY_CLASS, current ? CURRENT_CLASS : "", state === "undone" ? UNDONE_CLASS : ""].filter(name => name.length > 0).join(" ");
            const row = createButton(document, {className: classes, text: label, title, onClick: () => void this.workspace.jumpToHistory(depth)});
            row.setAttribute("role", "listitem");
            row.setAttribute(HISTORY_STEP_HOOK, String(depth));
            row.setAttribute(HISTORY_STATE_HOOK, state);
            if (current) row.setAttribute("aria-current", CURRENT_STEP);
            return row;
        }));
    }
}
