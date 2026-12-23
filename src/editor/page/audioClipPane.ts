import {AUDIO_CLIP_PANE_HOOK, AUDIO_PRELOAD_HOOK} from "../project/editorUiHooks";
import {createAudioPreviewButton} from "./audioPreviewButton";
import {clipPreloads} from "../model/audioClipSettings";
import {createElement} from "./dom";
import type {EditorWorkspace} from "../model/editorWorkspace";
import {errorText} from "../../engine/debugging/errorText";

const PANE_CLASS = "audio-clip-pane";
const PREVIEW_ROW_CLASS = "audio-clip-row";
const PREVIEW_BUTTON_CLASS = "audio-clip-preview";
const DURATION_CLASS = "audio-clip-duration";
const PRELOAD_LABEL_CLASS = "audio-clip-preload";
const PROBLEM_CLASS = "project-preview-error";
const CHECKBOX_CLASS = "field-input checkbox";
const CHECKBOX_TYPE = "checkbox";
const PRELOAD_TEXT = "Preload";
const PRELOAD_TITLE = "Fetch this clip with the scenes that use it. Off: fetch it the first time it plays. Saved in the clip's .clip.json file";
const UNMEASURED_TEXT = "Duration: play the clip to measure it";
const DURATION_DECIMALS = 2;

function durationText(seconds: number | undefined): string {
    return seconds === undefined ? UNMEASURED_TEXT : `Duration: ${seconds.toFixed(DURATION_DECIMALS)} s`;
}

export class AudioClipPane {
    public readonly element: HTMLElement;
    private readonly duration: HTMLElement;
    private readonly preload: HTMLInputElement;
    private readonly problem: HTMLElement;
    private reads = 0;

    public constructor(document: Document, private readonly workspace: EditorWorkspace, public readonly path: string) {
        this.element = createElement(document, "section", PANE_CLASS);
        this.element.setAttribute(AUDIO_CLIP_PANE_HOOK, path);
        const button = createAudioPreviewButton(document, workspace.clipPreview, PREVIEW_BUTTON_CLASS);
        button.show(path);
        this.duration = createElement(document, "span", DURATION_CLASS);
        const row = createElement(document, "div", PREVIEW_ROW_CLASS);
        row.append(button.element, this.duration);
        this.preload = createElement(document, "input", CHECKBOX_CLASS);
        this.preload.type = CHECKBOX_TYPE;
        this.preload.disabled = true;
        this.preload.setAttribute(AUDIO_PRELOAD_HOOK, path);
        this.preload.addEventListener("change", () => void this.setPreload(this.preload.checked));
        const label = createElement(document, "label", PRELOAD_LABEL_CLASS);
        label.title = PRELOAD_TITLE;
        label.append(this.preload, createElement(document, "span", "", PRELOAD_TEXT));
        this.problem = createElement(document, "p", PROBLEM_CLASS);
        this.problem.hidden = true;
        this.element.append(row, label, this.problem);
        this.showDuration();
        void this.readPreload();
        workspace.clipPreview.measure(path);
    }

    public showDuration(): void {
        this.duration.textContent = durationText(this.workspace.clipPreview.durationSecondsOf(this.path));
    }

    public async readPreload(): Promise<void> {
        const read = ++this.reads;
        try {
            const preload = await clipPreloads(this.workspace.files, this.path);
            if (read !== this.reads) return;
            this.preload.checked = preload;
            this.preload.disabled = false;
            this.problem.hidden = true;
        } catch (error) {
            if (read !== this.reads) return;
            this.preload.disabled = true;
            this.problem.textContent = errorText(error);
            this.problem.hidden = false;
        }
    }

    private async setPreload(preload: boolean): Promise<void> {
        this.preload.disabled = true;
        await this.workspace.setClipPreload(this.path, preload);
        await this.readPreload();
    }
}
