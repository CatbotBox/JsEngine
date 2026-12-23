import type {System, SystemCtor} from "../core/system";
import {CoopSessionSystem} from "./coopSessionSystem";

export const COOP_SYSTEMS: readonly SystemCtor<System>[] = [CoopSessionSystem];
