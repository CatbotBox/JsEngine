import type {System, SystemCtor} from "../core/system";
import {BodyMembershipSystem} from "./bodyMembershipSystem";
import {BroadphaseSystem} from "./broadphaseSystem";
import {ColliderGatherSystem} from "./colliderGatherSystem";
import {PhysicsSystemGroup} from "./physicsSystemGroup";

export const PHYSICS_SYSTEMS: readonly SystemCtor<System>[] = [PhysicsSystemGroup, BodyMembershipSystem, ColliderGatherSystem, BroadphaseSystem];
