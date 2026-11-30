import type {System, SystemCtor} from "../core/system";
import {UiModalLookSystem} from "./uiModalLookSystem";
import {UiModalOpenSystem, UiModalSystem} from "./uiModalSystem";

export const UI_MODAL_SYSTEMS: readonly SystemCtor<System>[] = [UiModalOpenSystem, UiModalSystem, UiModalLookSystem];
