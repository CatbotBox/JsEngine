import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {MS_PER_SECOND, Quaternions, Vec3} from "@jsengine/engine/math";
import {LocalRotation} from "@jsengine/engine/translation";

const IN_DEGREES = {deg: true};

export class Turning extends Component {
    public degreesPerSecond = 20;
}

export class TurningSystem extends System {
    private readonly _things = this.createEntityQuery([Turning, LocalRotation]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        this._things.stream({read: {turning: Turning}, write: {rotation: LocalRotation}})
            .forEach(({turning, rotation}) => {
                const turn = Quaternions.eulerToQuat(Vec3.alloc(0, turning.degreesPerSecond * seconds, 0), "YXZ", IN_DEGREES);
                rotation.xyzw = Quaternions.qNormalize(Quaternions.qMul(turn, rotation.xyzw));
            });
    }
}
