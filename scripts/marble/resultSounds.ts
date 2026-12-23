import {BLOWN_BOTTLE, GLASS_BAR, GLASS_TUBE, WOOD_BAR} from "../audio/instruments/glassAndWood";
import {SoundCanvas} from "../audio/soundCanvas";
import {SMALL_AIR} from "./openAir";

export function checkpoint(): SoundCanvas {
    return new SoundCanvas(1.4, 1341)
        .play(WOOD_BAR, "E5", {gain: 0.5, hold: 0.05})
        .phrase(GLASS_TUBE, ["B5", "E6"], [0.11, 0.3], 0.6)
        .play(GLASS_BAR, "B6", {gain: 0.2, start: 0.22, hold: 0.1})
        .room(SMALL_AIR, 0.3);
}

export function goal(): SoundCanvas {
    return new SoundCanvas(1.08, 1342)
        .phrase(WOOD_BAR, ["E5", "B5", "G#5", "E6", "B5", "G#6"], [0.07, 0.07, 0.07, 0.07, 0.07, 0.07], 0.55)
        .phrase(GLASS_BAR, ["E6", "G#6", "B6", "E7+B6+G#6"], [0.14, 0.14, 0.14, 0.2], 0.45)
        .play(BLOWN_BOTTLE, "E4", {gain: 0.4, start: 0.3, hold: 0.3})
        .room(SMALL_AIR, 0.25);
}

export function medalWon(): SoundCanvas {
    return new SoundCanvas(0.98, 1343)
        .phrase(GLASS_TUBE, ["B5", "B5", "E6+G#6+B6"], [0.12, 0.12, 0.25], 0.5)
        .phrase(WOOD_BAR, ["B4", "B4", "E5"], [0.12, 0.12, 0.1], 0.5)
        .play(BLOWN_BOTTLE, "B4", {gain: 0.45, start: 0.18, hold: 0.3})
        .play(GLASS_BAR, "E7", {gain: 0.3, start: 0.24, hold: 0.1})
        .room(SMALL_AIR, 0.3);
}

export function newBest(): SoundCanvas {
    return new SoundCanvas(1.6, 1344).phrase(GLASS_BAR, ["E6", "F#6", "B6", "C#7", "F#7", "B7"], [0.075, 0.075, 0.075, 0.075, 0.15, 0.3], 0.5).phrase(WOOD_BAR, ["E5", "B5", "F#6"], [0.15, 0.15, 0.15], 0.35).room(SMALL_AIR, 0.35);
}

export function menuMove(): SoundCanvas {
    return new SoundCanvas(0.3, 1305).play(WOOD_BAR, "B5", {gain: 0.7, hold: 0.02, velocity: 0.7}).play(GLASS_BAR, "B6", {gain: 0.12, hold: 0.02}).room(SMALL_AIR, 0.12);
}

export function menuConfirm(): SoundCanvas {
    return new SoundCanvas(0.95, 1306).play(WOOD_BAR, "E5", {gain: 0.6, hold: 0.02}).play(GLASS_BAR, "B6", {gain: 0.42, start: 0.075, hold: 0.1}).room(SMALL_AIR, 0.25);
}

export function menuBack(): SoundCanvas {
    return new SoundCanvas(0.8, 1307).play(GLASS_BAR, "B5", {gain: 0.34, hold: 0.05}).play(WOOD_BAR, "E5", {gain: 0.6, start: 0.075, hold: 0.02}).room(SMALL_AIR, 0.25);
}

export function menuDenied(): SoundCanvas {
    return new SoundCanvas(0.45, 1308).phrase(WOOD_BAR, ["C4", "B3"], [0.08, 0.05], 0.9).room(SMALL_AIR, 0.15);
}
