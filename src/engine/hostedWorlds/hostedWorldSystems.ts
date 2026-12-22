import type {System, SystemCtor} from "../core/system";
import {HostedWorldTriggerSystem} from "./hostedWorldTriggerSystem";

export const HOSTED_WORLD_SYSTEMS: readonly SystemCtor<System>[] = [HostedWorldTriggerSystem];
