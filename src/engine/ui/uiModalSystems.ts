import type {System, SystemCtor} from "../core/system";
import {UiModalLookSystem} from "./uiModalLookSystem";
import {UiModalSystem} from "./uiModalSystem";

export const UI_MODAL_SYSTEMS: readonly SystemCtor<System>[] = [UiModalSystem, UiModalLookSystem];
