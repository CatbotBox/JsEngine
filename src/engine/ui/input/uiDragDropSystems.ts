import type {System, SystemCtor} from "../../core/system";
import {UiDragDropSystem} from "./uiDragDropSystem";

export const UI_DRAG_DROP_SYSTEMS: readonly SystemCtor<System>[] = [UiDragDropSystem];
