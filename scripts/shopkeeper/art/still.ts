import type {Picture} from "./canvas";

export interface StillArt {
    readonly name: string;
    picture(): Picture;
}
