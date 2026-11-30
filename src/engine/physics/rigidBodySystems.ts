import type {System, SystemCtor} from "../core/system";
import {ContactSolverSystem} from "./contactSolverSystem";
import {ExternallyMovedSyncSystem} from "./externallyMovedSyncSystem";
import {PositionIntegrationSystem} from "./positionIntegrationSystem";
import {TranslationAfterPhysicsSystem} from "./translationAfterPhysicsSystem";
import {VelocityIntegrationSystem} from "./velocityIntegrationSystem";

export const RIGID_BODY_SYSTEMS: readonly SystemCtor<System>[] = [
    VelocityIntegrationSystem,
    ContactSolverSystem,
    PositionIntegrationSystem,
    TranslationAfterPhysicsSystem,
    ExternallyMovedSyncSystem,
];
