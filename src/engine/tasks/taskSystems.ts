import type {System, SystemCtor} from "../core/system";
import {TaskSystem} from "./taskSystem";

export const TASK_SYSTEMS: readonly SystemCtor<System>[] = [TaskSystem];
