import type {System, SystemCtor} from "../../core/system";
import {UiGridSystem} from "./uiGridSystem";

export const UI_GRID_SYSTEMS: readonly SystemCtor<System>[] = [UiGridSystem];
