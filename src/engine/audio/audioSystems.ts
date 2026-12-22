import type {System, SystemCtor} from "../core/system";
import {HOST_COMMAND_SYSTEMS} from "../hostCommands/hostCommandPlaybackGroup";
import {TASK_SYSTEMS} from "../tasks/taskSystems";
import {AudioSystem} from "./audioSystem";

export const AUDIO_SYSTEMS: readonly SystemCtor<System>[] = [AudioSystem, ...TASK_SYSTEMS, ...HOST_COMMAND_SYSTEMS];
