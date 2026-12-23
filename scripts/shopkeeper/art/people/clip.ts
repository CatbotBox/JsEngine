import type {PersonClip, Pose} from "./pose";

export const FACING_COUNTER = false;
export const FACING_DOOR = true;

export function clip(name: string, frameMs: number, mirrored: boolean, poses: readonly Pose[]): PersonClip {
    return {name, frameMs, mirrored, poses};
}
