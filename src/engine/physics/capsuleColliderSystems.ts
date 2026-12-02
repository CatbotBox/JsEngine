import type {System, SystemCtor} from "../core/system";
import {CapsuleColliderGatherSystem} from "./capsuleColliderGatherSystem";

export const CAPSULE_COLLIDER_SYSTEMS: readonly SystemCtor<System>[] = [CapsuleColliderGatherSystem];
