import type {System, SystemCtor} from "../../core/system";
import {UiToastSystem} from "./uiToastSystem";

export const UI_TOAST_SYSTEMS: readonly SystemCtor<System>[] = [UiToastSystem];
