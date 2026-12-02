import type {System, SystemCtor} from "../../core/system";
import {UiSliderLookSystem} from "./uiSliderLookSystem";
import {UiSliderSystem} from "./uiSliderSystem";

export const UI_SLIDER_SYSTEMS: readonly SystemCtor<System>[] = [UiSliderSystem, UiSliderLookSystem];
