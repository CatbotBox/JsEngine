import {FIRST_CLIP_NAME} from "../../engine/animation";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorFieldValue} from "../editorProtocol";
import {ANIMATION_CLIP_CHOICE_HOOK} from "../project/editorUiHooks";
import {createElement} from "./dom";
import {FieldEditorBase, fillSelect, MIXED_OPTION_VALUE, selectValue, showText, textInput, TYPING} from "./fieldEditorBase";
import type {FieldEditor, FieldEditorContext} from "./fieldEditorBase";
import {assetPathOf, parseStringText, stringText} from "../model/fieldValueText";
import {mixedValueOf} from "../model/multiSelection";

interface AnimationClipOption {
    readonly value: string;
    readonly label: string;
}

interface LoadedClipNames {
    readonly path: string;
    readonly names: readonly string[] | undefined;
}

export const FIRST_CLIP_LABEL = "First clip";
export const MISSING_CLIP_SUFFIX = " (missing)";

const ANIMATION_FIELD_KEY = "animation";
const SINGLE_PATH = 1;

function animationClipOptions(names: readonly string[], current: string | undefined): AnimationClipOption[] {
    const options: AnimationClipOption[] = [{value: FIRST_CLIP_NAME, label: FIRST_CLIP_LABEL}, ...names.map(name => ({value: name, label: name}))];
    if (current !== undefined && current !== FIRST_CLIP_NAME && !names.includes(current)) options.push({value: current, label: current + MISSING_CLIP_SUFFIX});
    return options;
}

function sameNames(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
    if (a === undefined || b === undefined) return a === b;
    return a.length === b.length && a.every((name, index) => name === b[index]);
}

class AnimationClipFieldEditor extends FieldEditorBase {
    private readonly select: HTMLSelectElement;
    private readonly input: HTMLInputElement;
    private readonly nullable: boolean;
    private shownControl: HTMLElement | undefined;
    private loaded: LoadedClipNames | undefined;
    private latestRequest = 0;

    public constructor(context: FieldEditorContext, document: Document) {
        super(context, document);
        this.nullable = context.field.kind === "string" && context.field.nullable;
        this.select = createElement(document, "select", "field-input");
        this.select.setAttribute("aria-label", this.fieldLabel);
        this.select.setAttribute(ANIMATION_CLIP_CHOICE_HOOK, context.typeName);
        this.select.addEventListener("change", () => {
            if (this.select.value !== MIXED_OPTION_VALUE) this.commitAll(this.select.value);
        });
        this.input = textInput(document, this.fieldLabel);
        this.sendWhileTyping(this.input, key => this.commitEach(() => this.parsedInput(), key, TYPING));
        this.input.addEventListener("change", () => this.commitAll(this.parsedInput()));
        this.showControl(this.input);
    }

    public override show(values: readonly EditorFieldValue[]): void {
        this.requestClipNames();
        super.show(values);
    }

    protected render(values: readonly EditorFieldValue[]): void {
        const names = this.namesForShownPath();
        const shared = mixedValueOf(values);
        const current = shared === undefined || shared.mixed ? undefined : stringText(shared.value);
        if (names === undefined) {
            this.showControl(this.input);
            showText(this.input, current);
            return;
        }
        this.showControl(this.select);
        fillSelect(this.select, animationClipOptions(names, current));
        selectValue(this.select, current);
    }

    private parsedInput(): SceneJsonValue {
        return parseStringText(this.input.value, {nullable: this.nullable});
    }

    private showControl(control: HTMLElement): void {
        if (this.shownControl === control) return;
        this.shownControl = control;
        this.element.replaceChildren(control);
    }

    private animationPath(): string | undefined {
        const siblings = this.context.siblingValues?.(ANIMATION_FIELD_KEY);
        if (siblings === undefined || siblings.length === 0) return undefined;
        const paths = new Set(siblings.map(assetPathOf));
        if (paths.size !== SINGLE_PATH) return undefined;
        return [...paths][0];
    }

    private namesForShownPath(): readonly string[] | undefined {
        const path = this.animationPath();
        const loaded = this.loaded;
        return path !== undefined && loaded !== undefined && loaded.path === path ? loaded.names : undefined;
    }

    private requestClipNames(): void {
        const request = ++this.latestRequest;
        const path = this.animationPath();
        const loading = path === undefined ? undefined : this.services.animationClipNames?.(path);
        if (path === undefined || loading === undefined) return;
        void loading.then(names => {
            if (request !== this.latestRequest) return;
            const previous = this.loaded;
            this.loaded = {path, names};
            if (previous !== undefined && previous.path === path && sameNames(previous.names, names)) return;
            if (!this.hasFocus()) this.render(this.values);
        });
    }
}

export function createAnimationClipFieldEditor(document: Document, context: FieldEditorContext): FieldEditor {
    return new AnimationClipFieldEditor(context, document);
}
