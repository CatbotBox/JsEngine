import type {System, SystemCtor} from "../../core/system";
import {UiModalLookSystem} from "./uiModalLookSystem";
import {UiModalPendingCloseSystem} from "./uiModalPendingCloseSystem";
import {UiModalOpenSystem, UiModalSystem} from "./uiModalSystem";

export const UI_MODAL_SYSTEMS: readonly SystemCtor<System>[] = [UiModalOpenSystem, UiModalSystem, UiModalLookSystem, UiModalPendingCloseSystem];
