import {FIRST_CLIP_NAME} from "./frameAnimation";
import {FrameAnimatorComponent} from "./frameAnimatorComponent";
import type {TextAnimation} from "./textAnimation";

export class TextSpriteAnimator extends FrameAnimatorComponent {
    public animation: TextAnimation | undefined;

    public constructor(animation?: TextAnimation, clip: string = FIRST_CLIP_NAME) {
        super(clip);
        this.animation = animation;
    }
}
