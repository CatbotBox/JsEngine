import {Component} from "../core/component";
import {FIRST_CLIP_NAME} from "./spriteAnimation";
import type {SpriteAnimation} from "./spriteAnimation";

export interface SpriteAnimatorPlayOptions {
    readonly restart?: boolean;
}

const KEEP_PLAYING: SpriteAnimatorPlayOptions = {};
const START_MS = 0;
const FIRST_FRAME = 0;

export class SpriteAnimator extends Component {
    public animation: SpriteAnimation | undefined;
    public clip: string;
    public speed = 1;
    public playing = true;
    public timeMs = START_MS;
    public frame = FIRST_FRAME;

    public constructor(animation?: SpriteAnimation, clip: string = FIRST_CLIP_NAME) {
        super();
        this.animation = animation;
        this.clip = clip;
    }

    public play(clip: string, options: SpriteAnimatorPlayOptions = KEEP_PLAYING): void {
        const changed = clip !== this.clip;
        this.clip = clip;
        this.playing = true;
        if (changed || options.restart === true) this.timeMs = this.startMs();
    }

    public stop(): void {
        this.playing = false;
    }

    private startMs(): number {
        if (this.speed >= 0) return START_MS;
        return this.animation?.clipNamed(this.clip)?.durationMs ?? START_MS;
    }
}
