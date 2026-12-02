import type {System, SystemCtor} from "../../core/system";
import {UiTooltipSystem} from "./uiTooltipSystem";

export const UI_TOOLTIP_SYSTEMS: readonly SystemCtor<System>[] = [UiTooltipSystem];
