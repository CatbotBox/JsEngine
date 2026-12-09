import type {System, SystemCtor} from "../core/system";
import {HostCommandPlaybackGroup} from "../hostCommands/hostCommandPlaybackGroup";
import {GamepadInputSystem} from "./gamepadInputSystem";
import {TouchControlsSystem} from "./touchControlsSystem";

export const TOUCH_CONTROL_SYSTEMS: readonly SystemCtor<System>[] = [TouchControlsSystem, GamepadInputSystem, HostCommandPlaybackGroup];
