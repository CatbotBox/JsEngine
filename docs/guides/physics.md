# Physics

<!-- page: examples/physics#run -->

The engine has rigid bodies that fall, collide, stack, roll and push each other, in 2D and 3D.

<!-- example: examples/physics#tower 2:1 text pixels 3D -->
![A wide tower of yellow and orange crates, hit by a pink ball](../images/physics-tower.png)

The same world can be drawn as text, as pixels or in 3D, and the physics is the same in all three. Click or tap the crates to
throw a ball at that point, or just **throw a ball**<!-- press: throwBall -->.

## Give an entity a body

An entity takes part in physics when it has a `PhysicsBody` and a collider. If it should move, it also needs a `Velocity`, and
an `AngularVelocity` if it should turn. These are the crates here:

<!-- example: examples/physics#bodies -->
![A crate rides on a pink lift, three more crates stand beside it](../images/physics-bodies.png)

<!-- code: examples/physics/scenes/bodies.scene.json#/entities/0/components keys: PhysicsBody BoxCollider Velocity AngularVelocity live: PhysicsBody.motionType PhysicsBody.mass>=0.00001 -->
```json
{
  "PhysicsBody": {
    "motionType": "Dynamic",
    "mass": 1
  },
  "BoxCollider": {
    "halfExtentX": 0.5,
    "halfExtentY": 0.5,
    "halfExtentZ": 0.5
  },
  "Velocity": {},
  "AngularVelocity": {}
}
```

`motionType` says what may move a body:

| Motion type | Moved by | Use it for |
| --- | --- | --- |
| `Dynamic` | gravity, collisions and its velocity | crates, balls |
| `Kinematic` | its velocity only; nothing can push it | lifts, doors |
| `Static` | nothing | floors, walls |

The lift is kinematic, so the crate on it can't press it down. The floor is static, so it needs no `Velocity`. The mass
of a dynamic body must be above 0.

The engine moves bodies with its `MotionSystem`. Your project has to name it in `jsengine.project.json`:

<!-- code: examples/physics/jsengine.project.json#/systems -->
```json
{
  "include": [
    "MotionSystem"
  ]
}
```

If you forget it, the game stops with an error that says so.

## Colliders

The collider is the shape that touches other things. A box slides down this slope, a ball and a capsule roll:

<!-- example: examples/physics#colliders -->
![A box, a ball and a capsule on a slope](../images/physics-colliders.png)

There are `BoxCollider`, `SphereCollider` and `CapsuleCollider`, and also `AABBCollider`, a box that never turns. Their size is
multiplied by the entity's scale.

There is no collider made from a mesh. Build a complicated shape from several child entities with a collider each. A dynamic
body itself must not have a parent.

## Friction

Friction holds things that touch. These crates and their ramp have a friction of `0.6`<!-- live: PhysicsBody.friction -->. From
about 0.4 up the crates stay where they are, at 0.1 they slide, and at 0 it is ice.

<!-- example: examples/physics#friction -->
![Four crates on a ramp](../images/physics-friction.png)

<!-- code: examples/physics/scenes/friction.scene.json#/entities/0/components keys: PhysicsBody live: PhysicsBody.friction -->
```json
{
  "PhysicsBody": {
    "friction": 0.6,
    "canSleep": false
  }
}
```

Both bodies count: the engine multiplies their friction and takes the square root. The default is 0.6.

## Bounce

`restitution` is the part of the speed that is left after a bounce. 0 doesn't bounce, 1 bounces forever.

<!-- example: examples/physics#bounce -->
![Five balls bounce on the floor](../images/physics-bounce.png)

<!-- code: examples/physics/scenes/bounce.scene.json#/entities/0/components keys: PhysicsBody live: PhysicsBody.restitution PhysicsBody.gravityFactor -->
```json
{
  "PhysicsBody": {
    "restitution": 0.8,
    "gravityFactor": 1
  }
}
```

When two bodies meet, the higher value counts. `gravityFactor` is for one body: 0 floats, 1 falls normally.

Gravity for the whole world is in the resource `PhysicsSettings`. Here it is `-9.81`<!-- live: PhysicsSettings.gravityUnitsPerSecondSquared.1 --> along the y axis.
In 3D y grows upwards, so a negative number pulls things down, and -9.81 is the gravity on Earth. In 2D y grows downwards, so
things only fall there if you set a positive number. Set `ignoreZ` in 2D games too, so that everything stays in one plane.

## Throw something

To throw a ball, spawn it and give it a velocity. A heavy ball pushes light crates away, and a light one bounces off them.
Click or tap the wall, or **throw a ball**<!-- press: throwBall -->:

<!-- example: examples/physics#wall -->
![Pink balls fly at a wall of crates](../images/physics-wall.png)

<!-- code: examples/physics/scenes/wall.scene.json#/entities/0/components live: BallThrower.unitsPerSecond BallThrower.mass>=0.00001 BallThrower.bounciness -->
```json
{
  "BallThrower": {
    "ball": {
      "path": "prefabs/ball.prefab.json"
    },
    "unitsPerSecond": 26,
    "mass": 4,
    "bounciness": 0.3
  }
}
```

The system does this for each ball:

<!-- code: examples/physics/scripts/ballThrower.ts#BallThrowingSystem.throwBall -->
```ts
private throwBall(thrower: Readonly<BallThrower>, from: Readonly<Vec3>): void {
    if (thrower.ball === undefined) return;
    const spawner = this.world.resources.get(PrefabSpawner);
    const ball = spawner.spawn(commandBufferOf(this.world), thrower.ball);
    ball.rootComponent(LocalPosition).xyz = from;
    const body = ball.rootComponent(PhysicsBody);
    body.mass = thrower.mass;
    body.restitution = thrower.bounciness;
    const velocity = ball.rootComponent(Velocity);
    velocity.xUnitsPerSecond = Vec.x(this._direction) * thrower.unitsPerSecond;
    velocity.yUnitsPerSecond = Vec.y(this._direction) * thrower.unitsPerSecond;
    velocity.zUnitsPerSecond = Vec.z(this._direction) * thrower.unitsPerSecond;
}
```

`rootComponent` gives you a component of the new entity before the entity exists, so it starts with the right values. Mass
does not change how fast things fall.

## When things touch

`ContactEvents` tells you which bodies began or stopped touching in this tick. These plates light up while a crate lies on
them. You can also **drop the crates**<!-- press: again --> again.

<!-- example: examples/physics#touch -->
![Three plates on the floor, two of them lit up by crates](../images/physics-touch.png)

The system makes a `ContactEvents` for the bodies it cares about:

<!-- code: examples/physics/scripts/plates.ts#PlateSystem._contacts -->
```ts
private readonly _contacts =
    new ContactEvents(this, [Plate], {others: [FallsAgain]});
```

Then it asks once per tick what changed:

<!-- code: examples/physics/scripts/plates.ts#PlateSystem.onUpdate -->
```ts
onUpdate(): void {
    const {entered, exited} = this._contacts.update();
    for (let i = 0; i < entered.count; i++) {
        this.plateOf(entered.subjectAt(i)).bodiesOnIt++;
    }
    for (let i = 0; i < exited.count; i++) {
        this.plateOf(exited.subjectAt(i)).bodiesOnIt--;
    }
    this._plates.stream({read: {plate: Plate}, write: {mesh: RenderMesh}})
        .forEach(({plate, mesh}) => {
            mesh.color = plate.bodiesOnIt > 0 ? PRESSED_COLOR : FREE_COLOR;
        });
}
```

If a body should notice others without stopping them, add a `Trigger` to it.

`PhysicsCasts` finds what a ray or a moving shape would hit, for example to aim or to find the ground below a player.

## What to look out for

- A body that lies still falls asleep and costs almost nothing. It wakes up when something touches it.
- Physics runs in ticks of a fixed length, so a tower falls the same way on a slow and a fast computer.
- Very fast and very small bodies can pass through thin walls. Make the wall thicker.
