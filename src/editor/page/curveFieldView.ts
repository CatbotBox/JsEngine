import type {EaseCurveKey} from "../../engine/animation/easeCurve";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {CURVE_ACTION_HOOK, CURVE_EDITOR_HOOK} from "../project/editorUiHooks";
import type {CurveAction, CurveEditorKind} from "../project/editorUiHooks";
import type {AssetValueView, AssetValueViewHost} from "./assetValueViews";
import {curveFileKeys, inlineCurveValue, readCurveFieldValue} from "../model/curveEditing";
import type {CurveFieldReading} from "../model/curveEditing";
import {CurveGraph} from "./curveGraph";
import {createButton, createElement} from "./dom";
import {LatestOnly} from "../model/latestOnly";
import {mixedValueOf} from "../model/multiSelection";
import {LINEAR_CURVE_VALUE} from "../model/tweenCurveCompanions";
import {errorText} from "../../engine/debugging/errorText";

type ShownCurve = CurveFieldReading | {readonly kind: "mixed"} | {readonly kind: "nothing"};

interface CurveFileState {
    readonly path: string;
    readonly keys: readonly EaseCurveKey[] | undefined;
    readonly problem: string | undefined;
}

export const MIXED_CURVES_TEXT = "The selection holds different curves";
export const LOADING_CURVE_TEXT = "Loading…";

const FIELD_EDITOR_KIND: CurveEditorKind = "field";
const VIEW_CLASS = "curve-field";
const MESSAGE_CLASS = "curve-message";
const ACTIONS_CLASS = "curve-actions";
const ACTION_BUTTON_CLASS = "curve-action";
const READ_ONLY = false;
const MIXED: ShownCurve = {kind: "mixed"};
const NOTHING: ShownCurve = {kind: "nothing"};

export class CurveFieldView implements AssetValueView {
    public readonly element: HTMLElement;
    private readonly graph: CurveGraph;
    private readonly message: HTMLElement;
    private readonly newButton: HTMLButtonElement;
    private readonly editFileButton: HTMLButtonElement;
    private readonly makeInlineButton: HTMLButtonElement;
    private readonly sender = new LatestOnly();
    private values: readonly EditorFieldValue[] = [];
    private file: CurveFileState | undefined;
    private loads = 0;

    public constructor(document: Document, private readonly host: AssetValueViewHost) {
        const label = host.fieldLabel;
        this.element = createElement(document, "div", VIEW_CLASS);
        this.element.setAttribute(CURVE_EDITOR_HOOK, FIELD_EDITOR_KIND);
        this.graph = new CurveGraph(document, {
            dragged: (keys, gesture) => this.sender.run(() => host.commit(inlineCurveValue(keys), gesture)),
            dragEnded: (_keys, gesture) => this.sender.whenDrained(() => host.endGesture(gesture)),
            replaced: keys => this.commitWhenDrained(inlineCurveValue(keys)),
        }, `${label} curve`);
        this.message = createElement(document, "p", MESSAGE_CLASS);
        this.newButton = this.actionButton(document, "newCurve", "New Curve", `Give ${label} a linear curve stored in the field`, () => this.commitWhenDrained(LINEAR_CURVE_VALUE));
        this.editFileButton = this.actionButton(document, "editFile", "Edit Curve File", `Select the curve file of ${label} in the Project view and edit it in the Inspector`, () => this.editFile());
        this.makeInlineButton = this.actionButton(document, "makeInline", "Make Inline", `Copy the keys of the curve file into ${label} so they can be edited here`, () => void this.makeInline());
        const actions = createElement(document, "div", ACTIONS_CLASS);
        actions.append(this.newButton, this.editFileButton, this.makeInlineButton);
        this.element.append(this.graph.element, this.message, actions);
        this.render();
    }

    public show(values: readonly EditorFieldValue[]): void {
        this.values = values;
        this.render();
    }

    private actionButton(document: Document, action: CurveAction, text: string, title: string, onClick: () => void): HTMLButtonElement {
        const button = createButton(document, {className: ACTION_BUTTON_CLASS, text, title, onClick});
        button.setAttribute(CURVE_ACTION_HOOK, action);
        return button;
    }

    private shown(): ShownCurve {
        const shared = mixedValueOf(this.values);
        if (shared === undefined) return NOTHING;
        return shared.mixed ? MIXED : readCurveFieldValue(shared.value);
    }

    private render(): void {
        const shown = this.shown();
        const path = shown.kind === "file" ? shown.path : undefined;
        this.newButton.hidden = shown.kind !== "empty";
        this.editFileButton.hidden = path === undefined;
        this.makeInlineButton.hidden = path === undefined;
        if (shown.kind === "inline") this.showGraph(shown.keys, !this.host.services.isReadOnly());
        else if (path !== undefined) this.showFile(path);
        else if (shown.kind === "mixed") this.showMessage(MIXED_CURVES_TEXT);
        else if (shown.kind === "invalid") this.showMessage(`This curve cannot be drawn: ${shown.problem}`);
        else this.showMessage(undefined);
    }

    private showGraph(keys: readonly EaseCurveKey[], editable: boolean): void {
        this.graph.element.hidden = false;
        this.message.hidden = true;
        this.graph.show(keys, editable);
    }

    private showMessage(text: string | undefined): void {
        if (this.graph.dragging) return;
        this.graph.element.hidden = true;
        this.message.hidden = text === undefined;
        this.message.textContent = text ?? "";
    }

    private showFile(path: string): void {
        const file = this.file;
        if (file === undefined || file.path !== path) {
            this.load(path);
            this.showMessage(LOADING_CURVE_TEXT);
            return;
        }
        if (file.keys !== undefined) this.showGraph(file.keys, READ_ONLY);
        else this.showMessage(file.problem ?? LOADING_CURVE_TEXT);
    }

    private load(path: string): void {
        const generation = ++this.loads;
        this.file = {path, keys: undefined, problem: undefined};
        void this.host.services.readProjectText(path)
            .then(text => curveFileKeys(text, path))
            .then(
                keys => this.loaded(generation, {path, keys, problem: undefined}),
                (error: unknown) => this.loaded(generation, {path, keys: undefined, problem: errorText(error)}),
            );
    }

    private loaded(generation: number, file: CurveFileState): void {
        if (generation !== this.loads) return;
        this.file = file;
        this.render();
    }

    private commitWhenDrained(value: SceneJsonValue): void {
        this.sender.whenDrained(() => void this.host.commit(value));
    }

    private editFile(): void {
        const shown = this.shown();
        if (shown.kind === "file") this.host.services.openProjectFile(shown.path);
    }

    private async makeInline(): Promise<void> {
        const shown = this.shown();
        if (shown.kind !== "file") return;
        try {
            this.commitWhenDrained(inlineCurveValue(curveFileKeys(await this.host.services.readProjectText(shown.path), shown.path)));
        } catch (error) {
            this.host.services.reportInvalid(`${this.host.fieldLabel}: ${errorText(error)}`);
        }
    }
}
