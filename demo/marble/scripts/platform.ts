import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import {Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {MovingPlatform, PlatformAxis} from "./components";

const NO_PAUSE_MS = 0;
const STOPPED = 0;

function positionAlong(position: Readonly<Pick<LocalPosition, "x" | "y" | "z">>, axis: PlatformAxis): number {
    if (axis === PlatformAxis.X) return position.x;
    return axis === PlatformAxis.Y ? position.y : position.z;
}

function velocityAlong(velocity: Velocity, axis: PlatformAxis): number {
    if (axis === PlatformAxis.X) return velocity.xUnitsPerSecond;
    return axis === PlatformAxis.Y ? velocity.yUnitsPerSecond : velocity.zUnitsPerSecond;
}

function setVelocityAlong(velocity: Velocity, axis: PlatformAxis, unitsPerSecond: number): void {
    if (axis === PlatformAxis.X) velocity.xUnitsPerSecond = unitsPerSecond;
    else if (axis === PlatformAxis.Y) velocity.yUnitsPerSecond = unitsPerSecond;
    else velocity.zUnitsPerSecond = unitsPerSecond;
}

function travelVelocityOf(platform: MovingPlatform): number {
    if (platform.pauseRemainingMs > NO_PAUSE_MS) return STOPPED;
    return platform.headingToMax ? platform.speedUnitsPerSecond : -platform.speedUnitsPerSecond;
}

function reachedEndOf(platform: MovingPlatform, at: number): boolean {
    return platform.headingToMax ? at >= platform.maxUnits : at <= platform.minUnits;
}

export class MovingPlatformSystem extends System {
    private readonly platforms = this.createEntityQuery([MovingPlatform, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.platforms);
    }

    onUpdate(): void {
        const deltaMs = this.world.time.deltaTimeMs;
        this.platforms.stream({read: {position: LocalPosition}, write: {platform: MovingPlatform, velocity: Velocity}}).consume(row => {
            const platform = row.platform, axis = platform.axis;
            if (platform.pauseRemainingMs > NO_PAUSE_MS) {
                platform.pauseRemainingMs = Math.max(NO_PAUSE_MS, platform.pauseRemainingMs - deltaMs);
            } else if (reachedEndOf(platform, positionAlong(row.position, axis))) {
                platform.headingToMax = !platform.headingToMax;
                platform.pauseRemainingMs = platform.pauseAtEndsMs;
            } else if (velocityAlong(row.velocity, axis) === travelVelocityOf(platform)) {
                return Unchanged;
            }
            setVelocityAlong(row.velocity, axis, travelVelocityOf(platform));
        });
    }
}
