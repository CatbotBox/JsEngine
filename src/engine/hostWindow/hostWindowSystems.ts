import type {System, SystemCtor} from "../core/system";
import {HostCommandPlaybackGroup} from "../hostCommands/hostCommandPlaybackGroup";
import {HostWindowSystem} from "./hostWindowSystem";

export const HOST_WINDOW_SYSTEMS: readonly SystemCtor<System>[] = [HostWindowSystem, HostCommandPlaybackGroup];
