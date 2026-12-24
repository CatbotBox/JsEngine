import {BeforeTranslationSystemGroup, Component, System} from "@jsengine/engine/core";
import {Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";

export class Lift extends Component {
    public lowest = 0;
    public highest = 3;
}

export class LiftSystem extends System {
    private readonly _lifts = this.createEntityQuery([Lift, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        this._lifts.stream({read: {lift: Lift, position: LocalPosition}, write: {velocity: Velocity}}).forEach(({lift, position, velocity}) => {
            const speed = Math.abs(velocity.yUnitsPerSecond);
            if (position.y <= lift.lowest) velocity.yUnitsPerSecond = speed;
            else if (position.y >= lift.highest) velocity.yUnitsPerSecond = -speed;
        });
    }
}
