import type {Recordings} from "../audio/recordings";
import {SoundShape} from "../audio/sound";
import type {Sound} from "../audio/sound";
import {REPEATED_TAKES} from "./repeatedTakes";
import {SHOP_DAY_SOUNDS} from "./shopDaySounds";
import {ShopCanvas} from "./shopNoises";
import {VISITOR_SOUNDS} from "./visitorSounds";

const FIRST_SEED = 1601;

export interface ShopSound {
    readonly file: string;
    readonly loudness: number;
    readonly seconds: number;
    readonly draw: (canvas: ShopCanvas) => ShopCanvas;
}

export function shopkeeperSounds(recordings: Recordings): readonly Sound[] {
    return [...SHOP_DAY_SOUNDS, ...VISITOR_SOUNDS, ...REPEATED_TAKES].map(({file, loudness, seconds, draw}, index) => ({
        file, shape: SoundShape.Mono, loudness, draw: () => draw(new ShopCanvas(recordings, seconds, FIRST_SEED + index)).inShop(),
    }));
}
