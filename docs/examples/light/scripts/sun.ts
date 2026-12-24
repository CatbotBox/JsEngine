import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {Quaternions, Vec3} from "@jsengine/engine/math";
import {LocalRotation} from "@jsengine/engine/translation";

const IN_DEGREES = {deg: true};

export class Sun extends Component {
    public heightDegrees = 28;
    public directionDegrees = 65;
}

export class SunSystem extends System {
    private readonly _suns = this.createEntityQuery([Sun, LocalRotation]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        this._suns.stream({read: {sun: Sun}, write: {rotation: LocalRotation}})
            .forEach(({sun, rotation}) => {
                const angles = Vec3.alloc(sun.heightDegrees, sun.directionDegrees, 0);
                rotation.xyzw = Quaternions.eulerToQuat(angles, "YXZ", IN_DEGREES);
            });
    }
}
