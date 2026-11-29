import type {System, SystemCtor} from "../core/system";
import {UiVectorFieldOrderSystem} from "./uiVectorFieldOrderSystem";
import {UiVectorFieldSystem} from "./uiVectorFieldSystem";

export const UI_VECTOR_FIELD_SYSTEMS: readonly SystemCtor<System>[] = [UiVectorFieldSystem, UiVectorFieldOrderSystem];
