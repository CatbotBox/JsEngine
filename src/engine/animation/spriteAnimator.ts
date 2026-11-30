import {FIRST_CLIP_NAME} from "./frameAnimation";
import {FrameAnimator} from "./frameAnimator";
import type {FrameAnimatorPlayOptions} from "./frameAnimator";
import type {SpriteAnimation} from "./spriteAnimation";

export type SpriteAnimatorPlayOptions = FrameAnimatorPlayOptions;

export class SpriteAnimator extends FrameAnimator {
    public animation: SpriteAnimation | undefined;

    public constructor(animation?: SpriteAnimation, clip: string = FIRST_CLIP_NAME) {
        super(clip);
        this.animation = animation;
    }
}
