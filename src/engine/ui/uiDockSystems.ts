import type {System, SystemCtor} from "../core/system";
import {UiDockOrderSystem} from "./uiDockOrderSystem";
import {UiDockSystem} from "./uiDockSystem";

export const UI_DOCK_SYSTEMS: readonly SystemCtor<System>[] = [UiDockSystem, UiDockOrderSystem];
