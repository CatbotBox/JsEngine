import {openModal} from "./dialogs";
import type {Modal} from "./dialogs";
import {createButton, createElement} from "./dom";
import {displayNameText} from "../model/displayName";
import {
    CLOSE_TEXT,
    DISPLAY_NAME_LABEL,
    DISPLAY_NAME_NOTE,
    DISPLAY_NAME_PLACEHOLDER,
    PREFERENCES_TITLE,
    SNAP_NOTE,
    SNAP_WAITING_NOTE,
    snapStepLabel,
    UI_SCALE_LABEL,
} from "../model/preferencesTexts";
import {SNAP_KINDS, snapStepChoicesOf, snapStepText} from "../model/snapSteps";
import type {SnapKind, SnapStepChoice, SnapSteps} from "../model/snapSteps";
import {uiScaleChoices} from "../model/uiScaleChoices";
import {MAX_DISPLAY_NAME_LENGTH} from "../project/collabProtocol";
import type {UiScale} from "./uiScale";
import {errorText} from "../../engine/debugging/errorText";

export interface PreferencesHost {
    readonly document: Document;

    uiScale(): Promise<UiScale>;

    displayName(): string | null;

    setDisplayName(text: string): void;

    snapSteps(): SnapSteps | undefined;

    setSnapStep(choice: SnapStepChoice): void;
}

const WINDOW_SCALE_NOTE = "Scales the whole window, the same as Ctrl+=, Ctrl+- and Ctrl+0.";
const PAGE_SCALE_NOTE = "Scales the editor in this browser tab; the browser's own zoom (Ctrl+=, Ctrl+-) also works.";

export class PreferencesDialog {
    private readonly modal: Modal;
    private readonly scaleSelect: HTMLSelectElement;
    private readonly nameInput: HTMLInputElement;
    private readonly shownName: string;
    private closed = false;

    private constructor(private readonly host: PreferencesHost, private readonly onClosed: () => void) {
        const document = host.document;
        this.modal = openModal(document, PREFERENCES_TITLE, "preferences", () => this.close());
        const scaleField = createElement(document, "label", "editor-modal-field");
        this.scaleSelect = createElement(document, "select", "field-input");
        for (const choice of uiScaleChoices()) {
            const option = createElement(document, "option", "", choice.label);
            option.value = String(choice.factor);
            this.scaleSelect.append(option);
        }
        this.scaleSelect.disabled = true;
        const scaleNote = createElement(document, "p", "editor-modal-message");
        scaleField.append(createElement(document, "span", "", UI_SCALE_LABEL), this.scaleSelect);
        const problem = createElement(document, "p", "editor-modal-problem");
        problem.hidden = true;
        const nameField = createElement(document, "label", "editor-modal-field");
        this.shownName = displayNameText(host.displayName());
        this.nameInput = createElement(document, "input", "field-input");
        this.nameInput.value = this.shownName;
        this.nameInput.placeholder = DISPLAY_NAME_PLACEHOLDER;
        this.nameInput.maxLength = MAX_DISPLAY_NAME_LENGTH;
        this.nameInput.addEventListener("change", () => host.setDisplayName(this.nameInput.value));
        nameField.append(createElement(document, "span", "", DISPLAY_NAME_LABEL), this.nameInput);
        const nameNote = createElement(document, "p", "editor-modal-message", DISPLAY_NAME_NOTE);
        const elements: HTMLElement[] = [scaleField, scaleNote, problem, nameField, nameNote, ...this.snapFields()];
        for (const element of elements) this.modal.dialog.insertBefore(element, this.modal.buttons);
        this.modal.buttons.append(createButton(document, {className: "primary", text: CLOSE_TEXT, title: CLOSE_TEXT, onClick: () => this.close()}));
        void host.uiScale().then(scale => {
            if (this.closed) return;
            scaleNote.textContent = scale.scalesWindow ? WINDOW_SCALE_NOTE : PAGE_SCALE_NOTE;
            this.scaleSelect.value = String(scale.factor);
            this.scaleSelect.disabled = false;
            this.scaleSelect.addEventListener("change", () => {
                problem.hidden = true;
                scale.set(Number(this.scaleSelect.value)).catch(error => {
                    problem.textContent = errorText(error);
                    problem.hidden = false;
                });
            });
            this.scaleSelect.focus();
        });
    }

    public static open(host: PreferencesHost, onClosed: () => void): PreferencesDialog {
        return new PreferencesDialog(host, onClosed);
    }

    public focus(): void {
        this.scaleSelect.focus();
    }

    public close(): void {
        if (this.closed) return;
        this.closed = true;
        if (this.nameInput.value !== this.shownName) this.host.setDisplayName(this.nameInput.value);
        this.modal.close();
        this.onClosed();
    }

    private snapFields(): HTMLElement[] {
        const document = this.host.document;
        const steps = this.host.snapSteps();
        if (steps === undefined) return [createElement(document, "p", "editor-modal-message", SNAP_WAITING_NOTE)];
        return [createElement(document, "p", "editor-modal-message", SNAP_NOTE), ...SNAP_KINDS.map(kind => this.snapField(kind, steps[kind]))];
    }

    private snapField(kind: SnapKind, current: number): HTMLElement {
        const document = this.host.document;
        const field = createElement(document, "label", "editor-modal-field");
        const select = createElement(document, "select", "field-input");
        for (const step of snapStepChoicesOf(kind, current)) {
            const option = createElement(document, "option", "", snapStepText({kind, step}));
            option.value = String(step);
            select.append(option);
        }
        select.value = String(current);
        select.addEventListener("change", () => this.host.setSnapStep({kind, step: Number(select.value)}));
        field.append(createElement(document, "span", "", snapStepLabel(kind)), select);
        return field;
    }
}
