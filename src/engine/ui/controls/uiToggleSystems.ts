import type {System, SystemCtor} from "../../core/system";
import {UiToggleLookSystem} from "./uiToggleLookSystem";
import {UiToggleSystem} from "./uiToggleSystem";

export const UI_TOGGLE_SYSTEMS: readonly SystemCtor<System>[] = [UiToggleSystem, UiToggleLookSystem];
