import type {Song} from "../audio/songMaster";
import {ENGINE_ROOM_SONG} from "./engineRoomSong";
import {LAVA_FIELD_SONG} from "./lavaFieldSong";
import {SKY_GARDEN_SONG} from "./skyGardenSong";
import {TITLE_SONG} from "./titleSong";
import {WORKSHOP_SONG} from "./workshopSong";

export const MARBLE_SONGS: readonly Song[] = [TITLE_SONG, WORKSHOP_SONG, ENGINE_ROOM_SONG, SKY_GARDEN_SONG, LAVA_FIELD_SONG];
