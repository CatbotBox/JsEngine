import type {System, SystemCtor} from "../core/system";
import {ContactSolverSystem} from "./contactSolverSystem";
import {VelocityIntegrationSystem} from "./velocityIntegrationSystem";

export const RIGID_BODY_SYSTEMS: readonly SystemCtor<System>[] = [VelocityIntegrationSystem, ContactSolverSystem];
