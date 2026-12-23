import {describe, expect, test} from "../testing/harness";
import {newWorldWithRigidBodies, positionAt, runTicks, TICKS_PER_SECOND, velocityOf} from "../testing/physicsTestRig";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {System} from "../core/system";
import {MovedByGameCode, MovedOutsidePhysics} from "../motion/externallyMoved";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {AABBCollider} from "./aabbCollider";
import {BodyMotionType} from "./bodyMotionType";
import {PhysicsBody} from "./physicsBody";

const DRIVE_UNITS_PER_TICK = 0.25;
const DRIVE_TICKS = 40;
const DRIFT_UNITS_PER_SECOND = 3;
const HALF_UNIT = 0.5;
const PUSHER_START_X = -2;
const CRATE_START_X = 0;
const NO_GRAVITY = 0;
const X = 0;
const ORIGIN = [0, 0, 0];
const IGNORE_Z = true;
const DRIVE_ROWS = {write: {position: LocalPosition, velocity: Velocity}};

class DriveSystem extends System {
    private readonly driven = this.createEntityQuery([MovedByGameCode, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        this.driven.stream(DRIVE_ROWS).consume(({position, velocity}) => {
            position.x += DRIVE_UNITS_PER_TICK;
            velocity.xUnitsPerSecond = DRIVE_UNITS_PER_TICK * TICKS_PER_SECOND;
        });
    }
}

function bodyOf(motionType: BodyMotionType): PhysicsBody {
    const body = new PhysicsBody(motionType);
    body.gravityFactor = NO_GRAVITY;
    return body;
}

describe("MovedByGameCode", () => {
    test("brings MovedOutsidePhysics, so neither the motion systems nor physics move it by its velocity", () => {
        const world = newWorldWithRigidBodies(MotionSystem, settings => settings.ignoreZ = IGNORE_Z);
        const entities = world.entityManager;
        const marker = entities.createEntity("marker", [new LocalPosition(), velocityOf(DRIFT_UNITS_PER_SECOND, 0, 0), new MovedByGameCode()]);
        const body = entities.createEntity("body", [new LocalPosition(), new LocalToWorld(), new AABBCollider(HALF_UNIT, HALF_UNIT, HALF_UNIT), velocityOf(DRIFT_UNITS_PER_SECOND, 0, 0),
            bodyOf(BodyMotionType.Kinematic), new MovedByGameCode()]);
        runTicks(world, DRIVE_TICKS);
        expect([marker, body].map(entity => entities.hasComponent(entity, MovedOutsidePhysics))).toEqual([true, true]);
        expect([positionAt(world, marker), positionAt(world, body)]).toEqual([ORIGIN, ORIGIN]);
    });

    test("a kinematic body moved by game code ends exactly where the code put it and still pushes a dynamic body with its velocity", () => {
        const world = newWorldWithRigidBodies(MotionSystem, settings => settings.ignoreZ = IGNORE_Z);
        world.getOrCreateSystem(DriveSystem);
        const entities = world.entityManager;
        const pusher = entities.createEntity("pusher", [new LocalPosition(PUSHER_START_X, 0, 0), new LocalToWorld(), new AABBCollider(HALF_UNIT, HALF_UNIT, HALF_UNIT),
            new Velocity(), bodyOf(BodyMotionType.Kinematic), new MovedByGameCode()]);
        const crate = entities.createEntity("crate", [new LocalPosition(CRATE_START_X, 0, 0), new LocalToWorld(), new AABBCollider(HALF_UNIT, HALF_UNIT, HALF_UNIT),
            new Velocity(), bodyOf(BodyMotionType.Dynamic)]);
        runTicks(world, DRIVE_TICKS);
        expect(positionAt(world, pusher)).toEqual([PUSHER_START_X + DRIVE_TICKS * DRIVE_UNITS_PER_TICK, 0, 0]);
        expect(positionAt(world, crate)[X]).toBeGreaterThan(CRATE_START_X + DRIVE_UNITS_PER_TICK);
    });
});
