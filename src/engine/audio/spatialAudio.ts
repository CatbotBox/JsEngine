const FULL_GAIN = 1;
const SILENT_GAIN = 0;
const CENTRE_PAN = 0;
const LEFT_PAN = -1;
const RIGHT_PAN = 1;
const DEGENERATE_LENGTH_UNITS = 1e-9;
const DROPPED_Z = 0;

export function linearRolloffGain(distanceUnits: number, minDistanceUnits: number, maxDistanceUnits: number): number {
    if (distanceUnits <= minDistanceUnits) return FULL_GAIN;
    if (distanceUnits >= maxDistanceUnits) return SILENT_GAIN;
    return (maxDistanceUnits - distanceUnits) / (maxDistanceUnits - minDistanceUnits);
}

export function listenerDistanceUnits(offsetX: number, offsetY: number, offsetZ: number, ignoreZ: boolean): number {
    const z = ignoreZ ? DROPPED_Z : offsetZ;
    return Math.sqrt(offsetX * offsetX + offsetY * offsetY + z * z);
}

export function stereoPan(offsetX: number, offsetY: number, offsetZ: number, rightX: number, rightY: number, rightZ: number, ignoreZ: boolean): number {
    const offsetDepth = ignoreZ ? DROPPED_Z : offsetZ, rightDepth = ignoreZ ? DROPPED_Z : rightZ;
    const offsetLength = Math.sqrt(offsetX * offsetX + offsetY * offsetY + offsetDepth * offsetDepth);
    const rightLength = Math.sqrt(rightX * rightX + rightY * rightY + rightDepth * rightDepth);
    if (offsetLength < DEGENERATE_LENGTH_UNITS || rightLength < DEGENERATE_LENGTH_UNITS) return CENTRE_PAN;
    const cosine = (offsetX * rightX + offsetY * rightY + offsetDepth * rightDepth) / (offsetLength * rightLength);
    return Math.min(RIGHT_PAN, Math.max(LEFT_PAN, cosine));
}
