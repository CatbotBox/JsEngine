import type {System, SystemCtor} from "../../core/system";
import {UiDockBuildSystem} from "./uiDockBuildSystem";
import {UiDockOrderSystem} from "./uiDockOrderSystem";
import {UiDockSystem} from "./uiDockSystem";

export const UI_DOCK_SYSTEMS: readonly SystemCtor<System>[] = [UiDockSystem, UiDockBuildSystem, UiDockOrderSystem];
