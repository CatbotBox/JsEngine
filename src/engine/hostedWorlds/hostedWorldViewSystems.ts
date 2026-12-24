import type {System, SystemCtor} from "../core/system";
import {HostedWorldViewSystem} from "./hostedWorldViewSystem";

export const HOSTED_WORLD_VIEW_SYSTEMS: readonly SystemCtor<System>[] = [HostedWorldViewSystem];
