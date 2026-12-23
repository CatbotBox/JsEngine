import {AUDIO_SYSTEMS} from "../../audio/audioSystems";
import type {AudioClip} from "../../audio/audioClip";
import type {Entity} from "../../core";
import {Unchanged} from "../../core";
import type {System, SystemCtor} from "../../core/system";
import {PointerButton} from "../../input/pointerButton";
import {UiControlSystem} from "../input/uiControlSystem";
import {UiEvents} from "../input/uiEvents";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import {UiText} from "../node/uiText";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiAudioPreview} from "./uiAudioPreview";
import {isPreviewSounding, UiAudioPreviews} from "./uiAudioPreviews";

const SHOWN_PREVIEWS = {read: {preview: UiAudioPreview}, write: {text: UiText}};

export class UiAudioPreviewSystem extends UiControlSystem {
    private readonly _shown = this.createEntityQuery([UiAudioPreview, UiText]);
    private _previews!: UiAudioPreviews;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate(): void {
        this._previews = this.world.resources.getOrCreate(UiAudioPreviews);
        this.world.resources.getOrCreate(UiEvents);
    }

    onUpdate(): void {
        const world = this.world, previews = this._previews;
        for (const click of world.resources.getOrCreate(UiEvents).of("click")) if (click.button === PointerButton.Left) this.toggle(click.target);
        let playingClipShown = false;
        this._shown.stream(SHOWN_PREVIEWS).consume(({preview, text}) => {
            const clip = preview.clip as AudioClip | undefined;
            if (clip !== undefined && clip === previews.playingClipOrNone) playingClipShown = true;
            const shownText = clip !== undefined && isPreviewSounding(previews.stateOf(world, clip)) ? preview.stopText : preview.playText;
            if (text.text === shownText) return Unchanged;
            text.text = shownText;
            return undefined;
        });
        if (!playingClipShown) previews.stop(world);
    }

    private toggle(target: Entity): void {
        const entityManager = this.entityManager;
        const preview = entityManager.exists(target) && acceptsUiInput(entityManager, target) ? entityManager.getComponent<UiAudioPreview>(target, UiAudioPreview) : undefined;
        if (preview?.clip !== undefined) this._previews.toggle(this.world, preview.clip, preview);
    }
}

export const UI_AUDIO_PREVIEW_SYSTEMS: readonly SystemCtor<System>[] = [UiAudioPreviewSystem, ...AUDIO_SYSTEMS];
