import type {System, SystemCtor} from "../../core/system";
import {AUDIO_SYSTEMS} from "../audioSystems";
import {MusicPlayerSystem} from "./musicPlayerSystem";

export const MUSIC_PLAYER_SYSTEMS: readonly SystemCtor<System>[] = [MusicPlayerSystem, ...AUDIO_SYSTEMS];
