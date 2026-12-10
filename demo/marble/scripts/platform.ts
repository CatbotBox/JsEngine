import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import {Velocity} from "@jsengine/engine/motion";
import {LocalPosition} from "@jsengine/engine/translation";
import {MovingPlatform, PlatformAxis} from "./components";

const NO_PAUSE_MS = 0;
const STOPPED = 0;
const PLATFORM_ROWS = {read: {position: LocalPosition}, write: {platform: MovingPlatform, velocity: Velocity}};

interface PlatformRow {
    readonly position: Readonly<Pick<LocalPosition, "x" | "y" | "z">>;
    readonly platform: MovingPlatform;
    readonly velocity: Velocity;
}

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
    private _deltaMs = NO_PAUSE_MS;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.platforms);
    }

    onUpdate(): void {
        this._deltaMs = this.world.time.deltaTimeMs;
        this.platforms.stream(PLATFORM_ROWS).consume(this.travel);
    }

    private readonly travel = (row: PlatformRow): typeof Unchanged | undefined => {
        const platform = row.platform, axis = platform.axis;
        if (platform.pauseRemainingMs > NO_PAUSE_MS) {
            platform.pauseRemainingMs = Math.max(NO_PAUSE_MS, platform.pauseRemainingMs - this._deltaMs);
        } else if (reachedEndOf(platform, positionAlong(row.position, axis))) {
            platform.headingToMax = !platform.headingToMax;
            platform.pauseRemainingMs = platform.pauseAtEndsMs;
        } else if (velocityAlong(row.velocity, axis) === travelVelocityOf(platform)) {
            return Unchanged;
        }
        setVelocityAlong(row.velocity, axis, travelVelocityOf(platform));
        return undefined;
    };
}
