import type {System, SystemCtor} from "../core/system";
import {HostCommandPlaybackGroup} from "../hostCommands/hostCommandPlaybackGroup";
import {GamepadInputSystem} from "./gamepadInputSystem";

export const GAMEPAD_SYSTEMS: readonly SystemCtor<System>[] = [GamepadInputSystem, HostCommandPlaybackGroup];
