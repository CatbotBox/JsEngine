import type {Song} from "../audio/songMaster";
import {BATTLE_INTENSE_SONG, BATTLE_SONG} from "./battleSongs";
import {GAME_OVER_STING, STAGE_CLEAR_STING} from "./stings";
import {TITLE_SONG} from "./titleSong";

export const TANKS_SONGS: readonly Song[] = [TITLE_SONG, BATTLE_SONG, BATTLE_INTENSE_SONG, STAGE_CLEAR_STING, GAME_OVER_STING];
