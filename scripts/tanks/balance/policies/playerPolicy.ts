import type {Mulberry32Random} from "../../../../src/engine/math";
import {PolicyKind} from "../runTypes";
import type {TankPerception} from "../perception";
import type {SeenTank} from "../seen";
import type {MovingBox, TankModel} from "../tankModel";

export const RELEASED = 0;
export const FORWARD = 1;
export const BACKWARD = -1;
export const TURN_RIGHT = 1;
export const TURN_LEFT = -1;

export interface PlayerCommand {
    turn: number;
    drive: number;
    fire: boolean;
}

export interface PolicyContext {
    readonly perception: TankPerception;
    readonly model: TankModel;
    readonly random: Mulberry32Random;
    readonly reactionFrames: number;
}

export interface PlayerPolicy {
    decide(command: PlayerCommand): void;
}

export const DEFAULT_REACTION_MS: Readonly<Record<PolicyKind, number>> = {
    [PolicyKind.Idle]: 0,
    [PolicyKind.Novice]: 450,
    [PolicyKind.Skilled]: 200,
};

export const IDLE_POLICY: PlayerPolicy = {
    decide(command: PlayerCommand): void {
        command.turn = command.drive = RELEASED;
        command.fire = false;
    },
};

export function release(command: PlayerCommand): void {
    command.turn = command.drive = RELEASED;
    command.fire = false;
}

export function isVulnerableAt(tank: Readonly<SeenTank>, tick: number): boolean {
    return tank.alive && tank.protectedUntilTick <= tick;
}

export function movingBoxOf(tank: Readonly<SeenTank>, vx: number, vy: number): MovingBox {
    return {x: tank.x, y: tank.y, vx, vy, halfX: tank.halfX, halfY: tank.halfY};
}
