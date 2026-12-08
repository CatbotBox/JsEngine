import type {System, SystemCtor} from "../../core/system";
import {UiColorFieldLookSystem} from "./uiColorFieldLookSystem";
import {UiColorFieldSystem} from "./uiColorFieldSystem";

export const UI_COLOR_FIELD_SYSTEMS: readonly SystemCtor<System>[] = [UiColorFieldSystem, UiColorFieldLookSystem];
