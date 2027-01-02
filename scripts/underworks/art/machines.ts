import {Canvas} from "../../shopkeeper/art/canvas";
import type {Picture} from "../../shopkeeper/art/canvas";
import {BRASS, DARK_STEEL, HOLE, LAMP_GLASS, RED_PAINT, STEEL, TILE_PX} from "./palette";

const GATE_WIDTH_PX = 6 * TILE_PX;
const GATE_HEIGHT_PX = 4 * TILE_PX;
const CRANK_WIDTH_PX = 40;
const CRANK_HEIGHT_PX = 48;
const LANDMARK_PX = 4 * TILE_PX;
const FULL_TURN = 2 * Math.PI;
const COG_TEETH = 10;

export function gate(): Picture {
    const middle = GATE_WIDTH_PX / 2;
    return new Canvas(GATE_WIDTH_PX, GATE_HEIGHT_PX)
        .layer(layer => layer.rect(0, 8, GATE_WIDTH_PX, GATE_HEIGHT_PX - 8, DARK_STEEL))
        .layer(layer => layer.rect(8, 16, middle - 10, GATE_HEIGHT_PX - 28, STEEL).rect(middle + 2, 16, middle - 10, GATE_HEIGHT_PX - 28, STEEL))
        .layer(layer => [34, 62, 90].forEach(y => layer.rect(14, y, middle - 22, 6, DARK_STEEL).rect(middle + 8, y, middle - 22, 6, DARK_STEEL)))
        .layer(layer => layer.ellipse(middle, 64, 30, 30, BRASS))
        .layer(layer => layer.ellipse(middle, 64, 20, 20, DARK_STEEL))
        .layer(layer => [0, 1, 2].forEach(spoke => {
            const angle = spoke * FULL_TURN / 3 - FULL_TURN / 4;
            layer.limb([[middle, 64], [middle + Math.cos(angle) * 24, 64 + Math.sin(angle) * 24]], 7, BRASS);
        }))
        .layer(layer => layer.ellipse(middle, 64, 7, 7, RED_PAINT))
        .layer(layer => [24, GATE_WIDTH_PX - 24].forEach(x => layer.ellipse(x, 8, 7, 7, LAMP_GLASS)))
        .outline();
}

export function crank(): Picture {
    return new Canvas(CRANK_WIDTH_PX, CRANK_HEIGHT_PX)
        .layer(layer => layer.rect(6, 34, 28, 12, DARK_STEEL))
        .layer(layer => layer.rect(13, 20, 14, 20, STEEL))
        .layer(layer => layer.ellipse(20, 18, 15, 14, BRASS))
        .layer(layer => layer.ellipse(20, 18, 9, 8, DARK_STEEL))
        .layer(layer => layer.limb([[20, 18], [31, 8]], 5, STEEL))
        .layer(layer => layer.ellipse(32, 7, 5, 5, RED_PAINT))
        .layer(layer => layer.ellipse(20, 18, 4, 4, STEEL))
        .outline();
}

export function cog(): Picture {
    const centre = LANDMARK_PX / 2;
    return new Canvas(LANDMARK_PX, LANDMARK_PX)
        .layer(layer => layer.fill((x, y) => {
            const distance = Math.hypot(x - centre, y - centre), tooth = Math.cos(Math.atan2(y - centre, x - centre) * COG_TEETH) > 0;
            return distance < (tooth ? 61 : 50);
        }, STEEL))
        .layer(layer => layer.ellipse(centre, centre, 38, 38, DARK_STEEL))
        .layer(layer => [0, 1, 2, 3].forEach(spoke => {
            const angle = (spoke + 0.5) * FULL_TURN / 4;
            layer.limb([[centre, centre], [centre + Math.cos(angle) * 40, centre + Math.sin(angle) * 40]], 14, STEEL);
        }))
        .layer(layer => layer.ellipse(centre, centre, 17, 17, BRASS))
        .layer(layer => layer.ellipse(centre, centre, 7, 7, HOLE))
        .outline();
}

export function boiler(): Picture {
    return new Canvas(LANDMARK_PX, LANDMARK_PX)
        .layer(layer => layer.rect(6, 92, 116, 32, DARK_STEEL))
        .layer(layer => layer.rect(86, 4, 20, 40, DARK_STEEL))
        .layer(layer => layer.ellipse(56, 62, 50, 50, STEEL).rect(6, 62, 100, 40, STEEL))
        .layer(layer => layer.rect(6, 70, 100, 7, BRASS).rect(80, 4, 32, 8, BRASS))
        .layer(layer => layer.ellipse(56, 96, 20, 16, HOLE))
        .layer(layer => layer.ellipse(40, 44, 13, 13, BRASS))
        .layer(layer => layer.ellipse(40, 44, 9, 9, LAMP_GLASS))
        .detail(layer => layer.limb([[40, 44], [46, 38]], 2, RED_PAINT))
        .layer(layer => layer.limb([[104, 60], [116, 60], [116, 100]], 10, BRASS))
        .outline();
}
