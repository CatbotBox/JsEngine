import type {System, SystemCtor} from "../core/system";
import {LastInputDeviceSystem} from "./lastInputDeviceSystem";

export const LAST_INPUT_DEVICE_SYSTEMS: readonly SystemCtor<System>[] = [LastInputDeviceSystem];
