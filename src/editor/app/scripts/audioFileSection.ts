import {AudioSource} from "@jsengine/engine/audio";
import type {AudioClip} from "@jsengine/engine/audio";
import type {Entity} from "@jsengine/engine/core";
import {UiInteractable, UiToggle, UiTooltip} from "@jsengine/engine/ui";
import type {UiEvent} from "@jsengine/engine/ui";
import {UiAudioPreviews} from "@jsengine/engine/ui/audio";
import type {ClipSettingsReading} from "../../model/clipSettingsFiles";
import {EditorAppAudioClips} from "./audioClips";
import {audioPreviewParts, NO_SOUND_TOOLTIP, showAudioPreview} from "./audioPreviewButton";
import {fillWidth, NO_TEXT, showDisabled, showText, textOf} from "./dialogTree";
import type {FileSection, FileSectionBuild} from "./fileSection";
import {plainButton, widgetOf} from "./inspectorDrawer";
import {rowLayout} from "./inspectorFoldoutParts";

export const PRELOAD_TEXT = "Preload";

const PRELOAD_TOOLTIP = "Fetch this clip with the scenes that use it. Off: fetch it the first time it plays. Saved in the clip's .clip.json file";
const MEASURING_TEXT = "Duration: …";
const DURATION_DECIMALS = 2;
const DISABLED = true;

function durationText({durationSeconds}: AudioClip): string {
    return durationSeconds === undefined ? MEASURING_TEXT : `Duration: ${durationSeconds.toFixed(DURATION_DECIMALS)} s`;
}

class AudioFileSection implements FileSection {
    private readonly preview: Entity;
    private readonly duration: Entity;
    private readonly preload: Entity;
    private readonly problem: Entity;
    private measured: AudioClip | undefined;
    private shownSettings: ClipSettingsReading | undefined;
    private saving = false;

    public constructor(private readonly build: FileSectionBuild) {
        const {tree, look, parent} = build;
        const row = tree.add(parent, "clip", [rowLayout(look), fillWidth()]);
        this.preview = tree.add(row, "clipPreview", audioPreviewParts());
        this.duration = tree.add(row, "clipDuration", [textOf(MEASURING_TEXT, look.text)]);
        this.preload = tree.add(parent, "clipPreload", [
            new UiToggle(), plainButton(), textOf(PRELOAD_TEXT), Object.assign(new UiInteractable(), {disabled: DISABLED}), Object.assign(new UiTooltip(), {text: PRELOAD_TOOLTIP}),
        ]);
        this.problem = tree.add(parent, "clipProblem", [Object.assign(textOf(NO_TEXT, look.note), {wrap: "word"}), fillWidth()]);
    }

    public handle(event: UiEvent): void {
        if (event.target !== this.preload || event.type !== "change") return;
        const toggle = widgetOf(this.build.world, this.preload, UiToggle);
        if (toggle !== undefined) void this.save(toggle.on);
    }

    public refresh(): void {
        const {world, path} = this.build;
        if (widgetOf(world, this.preload, UiToggle) === undefined) return;
        const clip = world.resources.getOrCreate(EditorAppAudioClips).clip(world, path);
        const silent = world.resources.getOrCreate(UiAudioPreviews).stateOf(world, clip) === "unavailable";
        if (clip !== this.measured && !silent) {
            this.measured = clip;
            AudioSource.loadClip(world, clip);
        }
        showAudioPreview(world, this.preview, path);
        showText(world, this.duration, silent ? NO_SOUND_TOOLTIP : durationText(clip));
        this.showSettings();
        showText(world, this.problem, this.shownSettings?.problem ?? clip.problem ?? NO_TEXT);
    }

    private showSettings(): void {
        const {world, workspace, readings, path} = this.build, settings = readings.clipSettings.reading(path);
        showDisabled(world, this.preload, workspace.readOnly || this.saving || settings.preload === undefined);
        if (this.saving || settings === this.shownSettings) return;
        this.shownSettings = settings;
        widgetOf(world, this.preload, UiToggle)!.on = settings.preload === true;
    }

    private async save(preload: boolean): Promise<void> {
        this.saving = true;
        const written = await this.build.workspace.setClipPreload(this.build.path, preload);
        this.saving = false;
        if (!written) this.shownSettings = undefined;
    }
}

export function audioFileSection(build: FileSectionBuild): FileSection {
    return new AudioFileSection(build);
}
