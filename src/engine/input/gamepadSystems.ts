import type {System, SystemCtor} from "../core/system";
import {GamepadInputSystem} from "./gamepadInputSystem";

export const GAMEPAD_SYSTEMS: readonly SystemCtor<System>[] = [GamepadInputSystem];
