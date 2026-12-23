import type {Entity} from "@jsengine/engine/core";
import {MIXED_VALUE_TEXT, UiTextField} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {jsonFieldText, parseJsonFieldText} from "../../model/fieldValueText";
import {shownChoiceOf} from "./choiceDrawers";
import {columnLayout, fillWidth, NO_TEXT, showText, textOf} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {focusedOrPressed, invalidEdit, NO_EDIT, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {foldoutPathOf, partName} from "./nestedFieldRows";
import {showIf} from "./shownEntities";
import {showTextArea, textAreaParts} from "./textAreaParts";
import type {ShownText} from "./textAreaParts";

interface RejectedText {
    readonly text: string;
    readonly reason: string;
}

function shownJsonOf(values: readonly EditorFieldValue[]): ShownText {
    const shown = shownChoiceOf(values);
    if (shown.mixed) return {text: NO_TEXT, placeholder: MIXED_VALUE_TEXT};
    return {text: shown.value === undefined ? NO_TEXT : jsonFieldText(shown.value), placeholder: NO_TEXT};
}

class JsonDrawer implements InspectorDrawer {
    public readonly widgets: readonly Entity[];
    public readonly coalesces = SEPARATE_STEPS;
    private readonly area: Entity;
    private readonly problem: Entity;
    private shown: ShownText;
    private rejected: RejectedText | undefined;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        const {world, services} = context, look = editorAppLookOf(world), path = foldoutPathOf(context);
        this.shown = shownJsonOf(values);
        const block = context.spawn("json", [columnLayout(look.inspector.rowGap), fillWidth()]);
        this.area = services.spawnUnder(block, partName(path, "jsonText"), textAreaParts(world, this.shown));
        this.problem = services.spawnUnder(block, partName(path, "jsonProblem"), [Object.assign(textOf(NO_TEXT, look.problem), {wrap: "word"}), fillWidth()]);
        services.adopt(block, [this.area, this.problem]);
        this.widgets = [this.area];
    }

    public show(values: readonly EditorFieldValue[]): boolean {
        const shown = shownJsonOf(values);
        if (shown.text !== this.shown.text) this.rejected = undefined;
        this.shown = shown;
        return this.render();
    }

    public editing(): boolean {
        return focusedOrPressed(this.context.world, this.widgets);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const text = target === this.area && event === "submit" ? widgetOf(this.context.world, this.area, UiTextField)?.text : undefined;
        if (text === undefined || text === this.rejected?.text) return NO_EDIT;
        this.rejected = undefined;
        if (text === this.shown.text) {
            this.render();
            return NO_EDIT;
        }
        const parsed = parseJsonFieldText(text);
        if (parsed.valid) return valuesEdit(sameValueForAll(values, parsed.value));
        this.rejected = {text, reason: parsed.reason};
        return invalidEdit(parsed.reason);
    }

    private render(): boolean {
        const {world} = this.context, {rejected, shown} = this;
        showText(world, this.problem, rejected?.reason ?? NO_TEXT);
        showIf(world, this.problem, rejected !== undefined);
        return showTextArea(world, this.area, {text: rejected?.text ?? shown.text, placeholder: shown.placeholder});
    }
}

export function jsonDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new JsonDrawer(context, values);
}
