import type {System, SystemCtor} from "../../core/system";
import {UiPickerRowSystem} from "./uiPickerRowSystem";
import {UiPickerSystem} from "./uiPickerSystem";

export const UI_PICKER_SYSTEMS: readonly SystemCtor<System>[] = [UiPickerSystem, UiPickerRowSystem];
