import {excerptOf} from "../audio/recordings";
import type {Excerpt, Recordings} from "../audio/recordings";
import {SoundCanvas} from "../audio/soundCanvas";
import {SHOP_ROOM} from "./parlour";

const ROOM_SHARE = 0.25;

interface Noise extends Excerpt {
    readonly file: string;
}

export const COIN_PILE: Noise = {file: "coins-dropped-in-wooden-moneybox", from: 0.86, seconds: 0.75, fadeSeconds: 0.35, speed: 0.9};
export const COIN_CLINK: Noise = {file: "coins-dropped-in-wooden-moneybox", from: 1.87, seconds: 0.36, fadeSeconds: 0.2, speed: 0.85};
export const COIN_DROP: Noise = {file: "coins-dropped-in-wooden-moneybox", from: 3.11, seconds: 0.4, fadeSeconds: 0.22, speed: 0.85};
export const COIN_LAST: Noise = {file: "coins-dropped-in-wooden-moneybox", from: 4.26, seconds: 0.34, fadeSeconds: 0.2, speed: 0.85};
export const PALM_SHAKE: Noise = {file: "shaking-coins-in-palm", from: 0.38, seconds: 0.2, fadeSeconds: 0.08, speed: 0.55};
export const DRAWER_OPEN: Noise = {file: "wooden-desk-drawer", from: 2.5, seconds: 0.24, fadeSeconds: 0.1};
export const DRAWER_SHUT: Noise = {file: "wooden-desk-drawer", from: 5.35, seconds: 0.45, fadeSeconds: 0.2};
export const PALM_SHAKE_LATE: Noise = {...PALM_SHAKE, from: 3.28};
export const PALM_SHAKE_EARLY: Noise = {...PALM_SHAKE, from: 1.09};
export const KNOCK: Noise = {file: "knocking-on-wood-or-door", from: 4.62, seconds: 0.16, fadeSeconds: 0.07};
export const SOFT_KNOCK: Noise = {file: "knocking-on-wood-or-door", from: 2.45, seconds: 0.14, fadeSeconds: 0.07};
export const FOOTSTEP: Noise = {file: "hardcover-books-dropped", from: 1.38, seconds: 0.18, fadeSeconds: 0.08, speed: 0.75};
export const HEAVY_STEP: Noise = {file: "hardcover-books-dropped", from: 2.45, seconds: 0.18, fadeSeconds: 0.08, speed: 0.75};
export const STAMP: Noise = {file: "hardcover-books-dropped", from: 4.81, seconds: 0.18, fadeSeconds: 0.09, speed: 1.1};
export const CLOTH_THUD: Noise = {file: "softcover-books-dropped", from: 3.9, seconds: 0.2, fadeSeconds: 0.1, speed: 0.9};
export const CLOTH_DROP: Noise = {...CLOTH_THUD, from: 1.83};
export const PAGE: Noise = {file: "book-paper-pages-assorted", from: 25.95, seconds: 0.26, fadeSeconds: 0.12};
export const SECOND_PAGE: Noise = {...PAGE, from: 53.56};
export const THIRD_PAGE: Noise = {...PAGE, from: 56.44};
export const PAGE_FLICK: Noise = {file: "book-paper-pages-assorted", from: 31.06, seconds: 0.16, fadeSeconds: 0.07};
export const PAPER_FOLD: Noise = {file: "turning-a-page", from: 1.45, seconds: 0.55, fadeSeconds: 0.25};
export const DOOR_SLAM: Noise = {file: "closing-an-old-door", from: 3.87, seconds: 0.7, fadeSeconds: 0.4, speed: 0.8};
export const HANDLE_CREAK: Noise = {file: "door-handle-creaking", from: 1.7, seconds: 0.3, fadeSeconds: 0.12, speed: 1.2};
export const LITTLE_BELLS: Noise = {file: "soothing-jingling-little-bells-ambience", from: 2.75, seconds: 1, fadeSeconds: 0.6, speed: 0.8};
export const BELL_TOUCH: Noise = {file: "striking-a-bell-15cm-large", from: 0.15, seconds: 0.45, fadeSeconds: 0.35};
export const BELL_STRIKE: Noise = {file: "striking-a-bell-15cm-large", from: 46.34, seconds: 1.1, fadeSeconds: 0.8, speed: 0.8};

export class ShopCanvas extends SoundCanvas {
    public constructor(private readonly recordings: Recordings, seconds: number, seed: number) {
        super(seconds, seed);
    }

    public put(noise: Noise, gain: number, start: number = 0): this {
        return this.add(() => excerptOf(this.recordings.named(`noises/${noise.file}.ogg`), noise), {gain, start});
    }

    public inShop(): this {
        return this.room(SHOP_ROOM, ROOM_SHARE);
    }
}
