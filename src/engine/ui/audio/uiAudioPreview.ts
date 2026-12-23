import type {AudioClip} from "../../audio/audioClip";
import {FULL_VOLUME, MASTER_BUS_NAME} from "../../audio/audioDefaults";
import {UiButton} from "../controls/uiButton";
import {UiNodeComponent} from "../node/uiNodeComponent";

export const PLAY_PREVIEW_GLYPH = "▶";
export const STOP_PREVIEW_GLYPH = "■";

export class UiAudioPreview extends UiNodeComponent {
    static override readonly requires = [UiButton];

    public clip: AudioClip | undefined;
    public volume = FULL_VOLUME;
    public bus = MASTER_BUS_NAME;
    public playText = PLAY_PREVIEW_GLYPH;
    public stopText = STOP_PREVIEW_GLYPH;
}
