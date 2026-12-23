import type {Entity} from "@jsengine/engine/core";
import {MIXED_VALUE_TEXT, UiTextField} from "@jsengine/engine/ui";
import type {EditorFieldValue} from "../../editorProtocol";
import {jsonFieldText, parseJsonFieldText} from "../../model/fieldValueText";
import {shownChoiceOf} from "./choiceDrawers";
import {columnLayout, fillWidth, NO_TEXT, showText} from "./dialogTree";
import {editorAppLookOf} from "./editorAppLook";
import {focusedOrPressed, invalidEdit, NO_EDIT, sameValueForAll, SEPARATE_STEPS, valuesEdit, widgetOf} from "./inspectorDrawer";
import type {DrawerContext, DrawerEdit, DrawerEvent, InspectorDrawer} from "./inspectorDrawer";
import {foldoutPathOf, partName} from "./nestedFieldRows";
import {showIf} from "./shownEntities";
import {showTextArea, textAreaParts} from "./textAreaParts";
import type {ShownText} from "./textAreaParts";
import {wrapMessageToColumn, wrappedMessageParts} from "./wrappedMessage";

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
    private readonly block: Entity;
    private readonly area: Entity;
    private readonly problem: Entity;
    private shown: ShownText;
    private rejected: RejectedText | undefined;

    public constructor(private readonly context: DrawerContext, values: readonly EditorFieldValue[]) {
        const {world, services} = context, look = editorAppLookOf(world), path = foldoutPathOf(context);
        this.shown = shownJsonOf(values);
        const block = this.block = context.spawn("json", [columnLayout(look.inspector.rowGap), fillWidth()]);
        this.area = services.spawnUnder(block, partName(path, "jsonText"), textAreaParts(world, this.shown));
        this.problem = services.spawnUnder(block, partName(path, "jsonProblem"), wrappedMessageParts(look.problem));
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

    public update(): void {
        wrapMessageToColumn(this.context.world, this.problem, this.block);
    }

    public edited(target: Entity, event: DrawerEvent, values: readonly EditorFieldValue[]): DrawerEdit | undefined {
        const text = target === this.area && event === "submit" ? widgetOf(this.context.world, this.area, UiTextField)?.text : undefined;
        if (text === undefined || text === this.rejected?.text) return NO_EDIT;
        this.rejected = undefined;
        this.showProblem();
        if (text === this.shown.text) {
            this.render();
            return NO_EDIT;
        }
        const parsed = parseJsonFieldText(text);
        if (parsed.valid) return valuesEdit(sameValueForAll(values, parsed.value));
        this.rejected = {text, reason: parsed.reason};
        return invalidEdit(parsed.reason);
    }

    private showProblem(): void {
        const {world} = this.context;
        showText(world, this.problem, this.rejected?.reason ?? NO_TEXT);
        showIf(world, this.problem, this.rejected !== undefined);
    }

    private render(): boolean {
        const {rejected, shown} = this;
        this.showProblem();
        return showTextArea(this.context.world, this.area, {text: rejected?.text ?? shown.text, placeholder: shown.placeholder});
    }
}

export function jsonDrawer(context: DrawerContext, values: readonly EditorFieldValue[]): InspectorDrawer {
    return new JsonDrawer(context, values);
}
