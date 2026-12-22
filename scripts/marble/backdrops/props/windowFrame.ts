import {boxDistance, Shape, shape} from "../shapes";

const WINDOW_HALF_DEPTH = 0.1;

export interface WindowCut {
    readonly paneHalfX: number;
    readonly paneHalfZ: number;
    readonly barHalf: number;
    readonly columns: number;
    readonly rows: number;
    readonly border: number;
}

export function windowFrame({paneHalfX, paneHalfZ, barHalf, columns, rows, border}: WindowCut): Shape {
    const pitchX = 2 * (paneHalfX + barHalf), pitchZ = 2 * (paneHalfZ + barHalf);
    const halfX = columns * pitchX / 2 + border, halfZ = rows * pitchZ / 2 + border;
    const nearestPane = (value: number, pitch: number, count: number): number => {
        const lowest = -(count - 1) / 2;
        return Math.max(0, Math.min(count - 1, Math.round(value / pitch - lowest))) * pitch + lowest * pitch;
    };
    return shape(halfX, WINDOW_HALF_DEPTH, halfZ, (x, y, z) => {
        const paneX = Math.abs(x - nearestPane(x, pitchX, columns)) - paneHalfX, paneZ = Math.abs(z - nearestPane(z, pitchZ, rows)) - paneHalfZ;
        return Math.max(boxDistance(x, y, z, halfX, WINDOW_HALF_DEPTH, halfZ, 0), -Math.max(paneX, paneZ));
    });
}
