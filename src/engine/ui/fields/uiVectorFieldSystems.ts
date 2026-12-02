import type {System, SystemCtor} from "../../core/system";
import {UiVectorFieldOrderSystem} from "./uiVectorFieldOrderSystem";
import {UiVectorFieldSyncSystem} from "./uiVectorFieldSyncSystem";
import {UiVectorFieldSystem} from "./uiVectorFieldSystem";

export const UI_VECTOR_FIELD_SYSTEMS: readonly SystemCtor<System>[] = [UiVectorFieldSyncSystem, UiVectorFieldSystem, UiVectorFieldOrderSystem];
