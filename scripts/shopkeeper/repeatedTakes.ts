import {CLOTH_DROP, COIN_DROP, COIN_LAST, PALM_SHAKE_EARLY, PALM_SHAKE_LATE, SECOND_PAGE, SOFT_KNOCK, THIRD_PAGE} from "./shopNoises";
import type {ShopSound} from "./sounds";

export const REPEATED_TAKES: readonly ShopSound[] = [
    {file: "haggle2", loudness: -23.5, seconds: 0.55, draw: canvas => canvas.put(PALM_SHAKE_LATE, 0.3).put(COIN_DROP, 0.9, 0.22)},
    {file: "haggle3", loudness: -23.5, seconds: 0.55, draw: canvas => canvas.put(PALM_SHAKE_EARLY, 0.3).put(COIN_LAST, 0.9, 0.25)},
    {file: "restock2", loudness: -23, seconds: 0.55, draw: canvas => canvas.put(CLOTH_DROP, 0.9).put(SOFT_KNOCK, 0.5, 0.15)},
    {file: "menuMove2", loudness: -26, seconds: 0.3, draw: canvas => canvas.put(SECOND_PAGE, 0.8)},
    {file: "menuMove3", loudness: -26, seconds: 0.3, draw: canvas => canvas.put(THIRD_PAGE, 0.8)},
];
