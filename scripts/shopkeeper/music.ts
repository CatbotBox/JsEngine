import type {Recordings} from "../audio/recordings";
import type {Song} from "../audio/songMaster";
import {shopDrums} from "./shopDrums";
import {shopSong} from "./shopSong";
import {titleSong} from "./titleSong";

export function shopkeeperSongs(recordings: Recordings): readonly Song[] {
    const drums = shopDrums(recordings);
    return [titleSong(drums), shopSong(drums)];
}
