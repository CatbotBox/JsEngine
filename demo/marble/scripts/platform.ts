import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import {Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {MovingPlatform} from "./components";

export class MovingPlatformSystem extends System {
    private readonly platforms = this.createEntityQuery([MovingPlatform, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.platforms);
    }

    onUpdate(): void {
        this.platforms.stream({read: {platform: MovingPlatform, position: LocalPosition}, write: {velocity: Velocity}}).consume(row => {
            const x = row.position.x, platform = row.platform, velocity = row.velocity;
            if (x >= platform.maxXUnits && velocity.xUnitsPerSecond > 0) velocity.xUnitsPerSecond = -platform.speedUnitsPerSecond;
            else if (x <= platform.minXUnits && velocity.xUnitsPerSecond <= 0) velocity.xUnitsPerSecond = platform.speedUnitsPerSecond;
            else return Unchanged;
        });
    }
}
