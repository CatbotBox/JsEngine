import {SpriteAnimator} from "@jsengine/engine/animation";
import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {LocalPosition} from "@jsengine/engine/translation";

const PICTURE_REPEATS_AFTER_UNITS = 120;

export class Stride extends Component {
    public unitsPerLoop = 12;
}

export class Passing extends Component {
    public share = 1;
}

export class PassingSystem extends System {
    private readonly _walkers = this.createEntityQuery([Stride, SpriteAnimator]);
    private readonly _scenery = this.createEntityQuery([Passing, LocalPosition]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        const walker = this._walkers.tryGetSingleton({stride: Stride, animator: SpriteAnimator});
        if (walker === undefined) return;
        const {stride, animator} = walker, clip = animator.animation?.clipNamed(animator.clip);
        if (clip === undefined || !animator.playing) return;
        const loops = this.world.time.deltaTimeMs * animator.speed / clip.durationMs;
        const units = loops * stride.unitsPerLoop;
        this._scenery.stream({read: {passing: Passing}, write: {position: LocalPosition}}).forEach(({passing, position}) => {
            const x = position.x - units * passing.share;
            position.x = x - Math.round(x / PICTURE_REPEATS_AFTER_UNITS) * PICTURE_REPEATS_AFTER_UNITS;
        });
    }
}
