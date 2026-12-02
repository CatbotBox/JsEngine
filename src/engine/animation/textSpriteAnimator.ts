import {FIRST_CLIP_NAME} from "./frameAnimation";
import {FrameAnimator} from "./frameAnimator";
import type {TextAnimation} from "./textAnimation";

export class TextSpriteAnimator extends FrameAnimator {
    public animation: TextAnimation | undefined;

    public constructor(animation?: TextAnimation, clip: string = FIRST_CLIP_NAME) {
        super(clip);
        this.animation = animation;
    }
}
