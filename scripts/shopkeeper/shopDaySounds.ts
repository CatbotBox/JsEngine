import {FIDDLE, FOLK_BASS, FOLK_CLARINET, FOLK_LUTE} from "../audio/instruments/folk";
import {
    BELL_TOUCH, CLOTH_THUD, COIN_CLINK, COIN_DROP, COIN_LAST, COIN_PILE, DOOR_SLAM, DRAWER_OPEN, DRAWER_SHUT, FOOTSTEP, HEAVY_STEP, KNOCK, LITTLE_BELLS, PAGE, PALM_SHAKE, PAPER_FOLD, STAMP,
} from "./shopNoises";
import type {ShopSound} from "./sounds";

export const SHOP_DAY_SOUNDS: readonly ShopSound[] = [
    {file: "doorBell", loudness: -22.5, seconds: 1.4, draw: canvas => canvas.put(DRAWER_OPEN, 0.3).put(LITTLE_BELLS, 0.8, 0.11)},
    {file: "sale", loudness: -22, seconds: 0.95, draw: canvas => canvas.put(COIN_PILE, 0.8).put(COIN_DROP, 0.5, 0.3).put(DRAWER_SHUT, 0.7, 0.62).put(BELL_TOUCH, 0.35, 0.7)},
    {
        file: "greatSale", loudness: -19, seconds: 1.15,
        draw: canvas => canvas
            .put(COIN_PILE, 0.75).put(COIN_CLINK, 0.6, 0.22).put(COIN_PILE, 0.6, 0.38).put(COIN_LAST, 0.5, 0.62).put(DRAWER_SHUT, 0.6, 0.86).put(BELL_TOUCH, 0.3, 0.94)
            .phrase(FOLK_LUTE, ["D4+A4", "F#4+D5", "A4+F#5", "D5+A5"], [0.11, 0.11, 0.11, 0.5], 0.5, 0.3),
    },
    {file: "haggle", loudness: -23.5, seconds: 0.55, draw: canvas => canvas.put(PALM_SHAKE, 0.3).put(COIN_CLINK, 0.9, 0.24)},
    {file: "walkOut", loudness: -23, seconds: 0.7, draw: canvas => canvas.put(FOOTSTEP, 0.6).put(FOOTSTEP, 0.5, 0.24).phrase(FOLK_CLARINET, ["F#4", "D4"], [0.12, 0.18], 0.35, 0.05)},
    {
        file: "stormOut", loudness: -20, seconds: 1.3,
        draw: canvas => canvas.put(FOOTSTEP, 0.45).put(HEAVY_STEP, 0.5, 0.2).put(FOOTSTEP, 0.55, 0.39).put(DOOR_SLAM, 1.4, 0.66).put(LITTLE_BELLS, 0.3, 0.74),
    },
    {file: "restock", loudness: -23, seconds: 0.55, draw: canvas => canvas.put(CLOTH_THUD, 0.9).put(KNOCK, 0.5, 0.16)},
    {
        file: "dayOver", loudness: -19, seconds: 1.75,
        draw: canvas => canvas
            .put(PAPER_FOLD, 0.25).put(STAMP, 0.6, 0.42)
            .phrase(FOLK_LUTE, ["A4", "F#4", "E4", "D4+A4+F#5"], [0.2, 0.2, 0.2, 0.9], 0.6, 0.45).phrase(FIDDLE, ["D5"], [0.75], 0.25, 1.05).play(FOLK_BASS, "D2", {gain: 0.5, start: 1.05, hold: 0.8}),
    },
    {
        file: "bankrupt", loudness: -19, seconds: 1.75,
        draw: canvas => canvas
            .put(DRAWER_OPEN, 0.7).put(COIN_LAST, 0.3, 0.2)
            .phrase(FOLK_CLARINET, ["F4", "E4", "D4"], [0.3, 0.3, 0.8], 0.55, 0.4).phrase(FOLK_BASS, ["D2", "A1", "D2"], [0.3, 0.3, 0.8], 0.6, 0.4).put(DOOR_SLAM, 0.5, 1.02),
    },
    {
        file: "deed", loudness: -18, seconds: 1.7,
        draw: canvas => canvas
            .put(PAPER_FOLD, 0.3).put(STAMP, 1, 0.45)
            .phrase(FOLK_LUTE, ["D4+F#4", "A4", "D5", "F#4+D5+A5"], [0.13, 0.13, 0.13, 0.9], 0.55, 0.5).phrase(FIDDLE, ["A4", "D5", "F#5"], [0.26, 0.13, 1], 0.35, 0.5)
            .phrase(FOLK_CLARINET, ["D5"], [0.9], 0.25, 0.9).play(FOLK_BASS, "D2", {gain: 0.6, start: 0.9, hold: 0.9}).put(LITTLE_BELLS, 0.25, 0.95),
    },
    {
        file: "goal", loudness: -19, seconds: 1.3,
        draw: canvas => canvas.put(KNOCK, 0.5).phrase(FOLK_LUTE, ["A4", "D5", "F#5+A5"], [0.11, 0.11, 0.5], 0.6, 0.02).phrase(FIDDLE, ["A5"], [0.5], 0.25, 0.24).put(BELL_TOUCH, 0.25, 0.24),
    },
    {file: "menuMove", loudness: -26, seconds: 0.3, draw: canvas => canvas.put(PAGE, 0.8)},
    {file: "menuConfirm", loudness: -21, seconds: 0.45, draw: canvas => canvas.put(COIN_DROP, 0.8)},
];
