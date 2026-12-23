import {Unchanged} from "@jsengine/engine/core";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {TranslationSystemGroup} from "@jsengine/engine/translation";
import {UiText, UiTooltip} from "@jsengine/engine/ui";
import {blueprintProblemText, graphProblems} from "../../model/blueprints";
import type {BlueprintCanvasController} from "../../model/blueprints";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintStatus} from "./blueprintComponents";
import {EditorAppLookSystem} from "./editorAppLookSystem";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSystem} from "./editorAppSystem";

export const BLUEPRINT_STATUS_HINT = "Right click or Space adds a node, drag from a pin to connect, middle or right drag pans";
export const BLUEPRINT_REPORT_FAILED_PREFIX = "Report failed: ";
export const BLUEPRINT_CHANGED_ON_DISK_TEXT = "Changed on disk since it was opened";

const STATUS_COMPONENTS = {write: {text: UiText, tooltip: UiTooltip}};
const STATUS_SEPARATOR = "; ";
const NOTHING_SHOWN = "";

export function blueprintStatusOf(canvas: BlueprintCanvasController, debugStatusOrNone: string | undefined): string {
    const editor = canvas.editor, report = editor.report, layout = editor.layout;
    const parts: string[] = [];
    if (debugStatusOrNone !== undefined) parts.push(debugStatusOrNone);
    if (canvas.status !== undefined) parts.push(canvas.status);
    if (editor.problem !== undefined) parts.push(editor.problem);
    if (editor.reportError !== undefined) parts.push(BLUEPRINT_REPORT_FAILED_PREFIX + editor.reportError);
    if (report !== undefined && layout !== undefined) parts.push(...graphProblems(report, new Set(layout.byId.keys())).map(problem => blueprintProblemText(problem, "inTheGraph")));
    if (editor.changedOnDisk) parts.push(BLUEPRINT_CHANGED_ON_DISK_TEXT);
    return parts.length === 0 ? BLUEPRINT_STATUS_HINT : parts.join(STATUS_SEPARATOR);
}

export class EditorAppBlueprintStatusSystem extends EditorAppSystem {
    private readonly _lines = this.createEntityQuery([EditorAppBlueprintStatus, UiText, UiTooltip]);

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TranslationSystemGroup, EditorAppBlueprintInputSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [...super.updateBefore(), EditorAppLookSystem];
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this._lines);
    }

    onUpdate(): void {
        const project = this.world.resources.getOrCreate(EditorAppProject), canvas = project.blueprints.canvas();
        const shown = canvas === undefined ? NOTHING_SHOWN : blueprintStatusOf(canvas, project.blueprints.debug.statusOf(canvas.editor, project.workspace));
        this._lines.stream(STATUS_COMPONENTS).consume(({text, tooltip}) => {
            if (text.text === shown) return Unchanged;
            text.text = shown;
            tooltip.text = shown;
            return undefined;
        });
    }
}
