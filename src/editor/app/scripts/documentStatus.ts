import {Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {HostWindow} from "@jsengine/engine/hostWindow";
import {UiText, UiTooltip} from "@jsengine/engine/ui";
import {documentTitleText} from "../../model/documentTitle";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {editorAppLookOf} from "./editorAppLook";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";
import {EditorAppDocumentTitle, EditorAppStatusMessage} from "./menuComponents";

export const EDITOR_TITLE = "JsEngine editor";
export const NOT_SAVED_YET_TOOLTIP = "Not saved yet";

const NO_TEXT = "";
const LINE_BREAK = "\n";
const LINE_COMPONENTS = {write: {text: UiText, tooltip: UiTooltip}};

function titleOf(workspace: EditorWorkspace): string {
    const {name, dirty} = workspace.scenes.activeTab;
    return documentTitleText(workspace.session.project.name, name, dirty);
}

export class EditorAppDocumentStatusSystem extends EditorAppSystem {
    private readonly _messages = this.createEntityQuery([EditorAppStatusMessage, UiText, UiTooltip]);
    private readonly _titles = this.createEntityQuery([EditorAppDocumentTitle, UiText, UiTooltip]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), EditorAppLookSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._messages);
        this.requireAnyForUpdate(this._titles);
    }

    onUpdate(): void {
        const resources = this.world.resources, project = resources.getOrCreate(EditorAppProject), workspace = project.workspace;
        const title = workspace === undefined ? NO_TEXT : titleOf(workspace);
        const path = workspace === undefined ? NO_TEXT : workspace.scenes.activeEntry()?.path ?? NOT_SAVED_YET_TOOLTIP;
        resources.getOrCreate(HostWindow).showTitle(title === NO_TEXT ? EDITOR_TITLE : title);
        this._titles.stream(LINE_COMPONENTS).consume(({text, tooltip}) => {
            if (text.text === title && tooltip.text === path) return Unchanged;
            text.text = title;
            tooltip.text = path;
            return undefined;
        });
        const notice = project.notices.latest, message = notice?.text ?? NO_TEXT, onOneLine = message.replaceAll(LINE_BREAK, " "), look = editorAppLookOf(this.world);
        const foreground = notice === undefined || notice.level === "info" ? look.note : look.consoleLevels[notice.level];
        this._messages.stream(LINE_COMPONENTS).consume(({text, tooltip}) => {
            if (tooltip.text === message && text.foreground === foreground) return Unchanged;
            text.text = onOneLine;
            text.foreground = foreground;
            tooltip.text = message;
            return undefined;
        });
    }
}
