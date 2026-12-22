import {FIRST_CLIP_NAME} from "./frameAnimation";
import {FrameAnimatorComponent} from "./frameAnimatorComponent";
import type {FrameAnimatorPlayOptions} from "./frameAnimatorComponent";
import type {SpriteAnimation} from "./spriteAnimation";

export type SpriteAnimatorPlayOptions = FrameAnimatorPlayOptions;

export class SpriteAnimator extends FrameAnimatorComponent {
    public animation: SpriteAnimation | undefined;

    public constructor(animation?: SpriteAnimation, clip: string = FIRST_CLIP_NAME) {
        super(clip);
        this.animation = animation;
    }
}
