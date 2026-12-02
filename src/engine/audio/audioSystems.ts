import type {System, SystemCtor} from "../core/system";
import {HOST_COMMAND_SYSTEMS} from "../hostCommands/hostCommandPlaybackGroup";
import {AudioSystem} from "./audioSystem";

export const AUDIO_SYSTEMS: readonly SystemCtor<System>[] = [AudioSystem, ...HOST_COMMAND_SYSTEMS];
