import {FIDDLE, FOLK_BASS, FOLK_CLARINET, FOLK_LUTE} from "../audio/instruments/folk";
import {
    BELL_STRIKE, BELL_TOUCH, CLOTH_THUD, COIN_CLINK, COIN_DROP, COIN_LAST, COIN_PILE, DRAWER_SHUT, HANDLE_CREAK, KNOCK, LITTLE_BELLS, PAGE, PAGE_FLICK, PAPER_FOLD, SOFT_KNOCK, STAMP,
} from "./shopNoises";
import type {ShopSound} from "./sounds";

export const VISITOR_SOUNDS: readonly ShopSound[] = [
    {file: "trustGained", loudness: -22, seconds: 0.75, draw: canvas => canvas.put(SOFT_KNOCK, 0.3).phrase(FOLK_LUTE, ["A4", "D5+F#5"], [0.1, 0.35], 0.7, 0.02)},
    {file: "trustLost", loudness: -22, seconds: 0.75, draw: canvas => canvas.put(SOFT_KNOCK, 0.3).phrase(FOLK_LUTE, ["F4", "D4+Ab4"], [0.1, 0.35], 0.7, 0.02)},
    {file: "gift", loudness: -21, seconds: 1.05, draw: canvas => canvas.put(PAPER_FOLD, 0.5).phrase(FOLK_LUTE, ["D5", "F#5", "A5"], [0.08, 0.08, 0.35], 0.45, 0.34).put(BELL_TOUCH, 0.3, 0.5)},
    {file: "crackFound", loudness: -23, seconds: 0.5, draw: canvas => canvas.put(HANDLE_CREAK, 0.6).put(KNOCK, 0.7, 0.2)},
    {file: "ouch", loudness: -22, seconds: 0.45, draw: canvas => canvas.put(CLOTH_THUD, 0.8).phrase(FIDDLE, ["Eb5", "C5"], [0.07, 0.14], 0.45, 0.04)},
    {file: "dealSealed", loudness: -21.5, seconds: 0.75, draw: canvas => canvas.put(PAGE_FLICK, 0.5).put(STAMP, 0.9, 0.22).phrase(FOLK_LUTE, ["D4+A4"], [0.3], 0.5, 0.24)},
    {file: "orderHandedOver", loudness: -21, seconds: 1, draw: canvas => canvas.put(CLOTH_THUD, 0.8).put(COIN_PILE, 0.6, 0.2).phrase(FOLK_LUTE, ["A4", "D5", "A5"], [0.09, 0.09, 0.3], 0.5, 0.34)},
    {
        file: "marketOpens", loudness: -19.5, seconds: 1.15,
        draw: canvas => canvas
            .put(LITTLE_BELLS, 0.5).put(KNOCK, 0.5).put(KNOCK, 0.5, 0.22).phrase(FIDDLE, ["A4", "D5", "E5", "F#5", "A5"], [0.11, 0.11, 0.11, 0.11, 0.35], 0.4, 0.22).phrase(FOLK_BASS, ["D2", "A2"], [0.33, 0.4], 0.45, 0.22),
    },
    {file: "goodNews", loudness: -22, seconds: 0.8, draw: canvas => canvas.put(PAGE_FLICK, 0.45).phrase(FOLK_LUTE, ["E5", "F#5", "D5+A5"], [0.07, 0.07, 0.35], 0.5, 0.14)},
    {file: "badNews", loudness: -22, seconds: 0.8, draw: canvas => canvas.put(PAGE_FLICK, 0.45).phrase(FOLK_LUTE, ["E5", "Eb5", "Bb4"], [0.07, 0.07, 0.35], 0.6, 0.14)},
    {file: "fined", loudness: -21, seconds: 1, draw: canvas => canvas.put(STAMP, 1).put(COIN_PILE, 0.5, 0.18).phrase(FOLK_CLARINET, ["F4+D4"], [0.35], 0.3, 0.1)},
    {file: "crateBought", loudness: -21.5, seconds: 0.95, draw: canvas => canvas.put(COIN_CLINK, 0.6).put(DRAWER_SHUT, 0.9, 0.22).put(KNOCK, 0.6, 0.42)},
    {file: "templeGift", loudness: -21, seconds: 1.15, draw: canvas => canvas.put(COIN_LAST, 0.5).put(COIN_DROP, 0.4, 0.14).put(BELL_STRIKE, 0.7, 0.3)},
];
