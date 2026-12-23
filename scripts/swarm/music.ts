import type {Song} from "../audio/songMaster";
import {BOSS_SONG} from "./bossSong";
import {GAMEPLAY_SONG} from "./gameplaySong";
import {TITLE_SONG} from "./titleSong";

export const SWARM_SONGS: readonly Song[] = [TITLE_SONG, GAMEPLAY_SONG, BOSS_SONG];
