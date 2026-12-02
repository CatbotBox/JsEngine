import type {AngularVelocity} from "../motion/angularVelocity";

const UNDAMPED = 1;

export function dampingFactor(stepSeconds: number, dampingPerSecond: number): number {
    return UNDAMPED / (UNDAMPED + stepSeconds * dampingPerSecond);
}

export function dampAngularVelocity(angular: AngularVelocity, damping: number, keepZ: boolean): void {
    if (keepZ) {
        angular.xRadiansPerSecond *= damping;
        angular.yRadiansPerSecond *= damping;
    }
    angular.zRadiansPerSecond *= damping;
}
