# Physics

The engine has rigid bodies that fall, collide, stack, roll and push each other, in 2D and 3D.

<!-- example: examples/crate-tower Tower.floors Tower.cratesPerFloor BallThrower.unitsPerSecond BallThrower.mass BallThrower.bounciness -->
![A tower of crates on a blue floor, half knocked over by red balls](../images/crate-tower.png)

Click or tap to throw a ball at that point. Space builds the tower again.

## Give an entity a body

An entity takes part in physics when it has a `PhysicsBody` and a collider. The crate of the tower is a prefab with these
components:

<!-- code: examples/crate-tower/prefabs/crate.prefab.json#/entities/0/components -->
```json
{
  "LocalPosition": {
    "xyz": [0, 0, 0]
  },
  "LocalRotation": {
    "xyzw": [0, 0, 0, 1]
  },
  "LocalToWorld": {},
  "RenderMesh": {
    "mesh": {
      "path": "builtin:cube"
    },
    "color": "#d9964a"
  },
  "PhysicsBody": {
    "mass": 1,
    "friction": 0.6,
    "restitution": 0
  },
  "BoxCollider": {
    "halfExtentX": 0.5,
    "halfExtentY": 0.5,
    "halfExtentZ": 0.5
  },
  "Velocity": {},
  "AngularVelocity": {},
  "Crate": {}
}
```

`PhysicsBody` has one of three motion types:

| Motion type | Moved by | Use it for |
| --- | --- | --- |
| `Dynamic` | gravity, collisions and its velocity | crates, balls |
| `Kinematic` | its velocity only; nothing can push it | lifts, doors |
| `Static` | nothing | floors, walls |

A dynamic body also needs a `Velocity`, and an `AngularVelocity` if it should turn. The floor is a static body with only a
collider.

The engine moves bodies with its `MotionSystem`. Your project has to name it in `jsengine.project.json`:

<!-- code: examples/crate-tower/jsengine.project.json#/systems -->
```json
{
  "include": [
    "MotionSystem"
  ]
}
```

If you forget it, the game stops with an error that says so.

## Colliders

The shapes are `BoxCollider`, `SphereCollider` and `CapsuleCollider`, and `AABBCollider`, a box that never turns. Their size is
multiplied by the entity's scale. There is no collider made from a mesh. Build a complicated shape from several child
entities with a collider each. The body itself must not have a parent if it is dynamic.

A `Trigger` on an entity with a collider makes it notice others without stopping them.

## Throw something

To throw a ball, spawn it and give it a velocity. The system sets the position, the mass and the velocity, and physics
does the rest:

<!-- code: examples/crate-tower/scripts/ballThrower.ts#BallThrowingSystem.onUpdate -->
```ts
onUpdate(): void {
    const input = this.world.resources.get(Input);
    if (!input.buttonPressed(PointerButton.Left)) return;
    const thrower = this._throwers.tryGetSingleton({thrower: BallThrower})?.thrower;
    const camera = this._cameras.tryGetSingleton({fov: FieldOfView, screen: ScreenSize, place: LocalToWorld});
    if (thrower?.ball === undefined || camera === undefined) return;

    this.aimThrough(input.pointerX, input.pointerY, camera);
    const ball = this.world.resources.get(PrefabSpawner).spawn(commandBufferOf(this.world), thrower.ball);
    ball.rootComponent(LocalPosition).xyz = camera.place.position;
    const body = ball.rootComponent(PhysicsBody);
    body.mass = thrower.mass;
    body.restitution = thrower.bounciness;
    const velocity = ball.rootComponent(Velocity);
    velocity.xUnitsPerSecond = Vec.x(this._direction) * thrower.unitsPerSecond;
    velocity.yUnitsPerSecond = Vec.y(this._direction) * thrower.unitsPerSecond;
    velocity.zUnitsPerSecond = Vec.z(this._direction) * thrower.unitsPerSecond;
}
```

`rootComponent` gives you a component of the new entity before the entity exists, so that it starts with the right values.

## Friction, bounce and mass

- `mass`: a heavy ball pushes light crates away, and a light one bounces off them. Mass does not change how fast things
  fall.
- `friction`: 0 is ice. The default is 0.6.
- `restitution`: how much speed is left after a bounce. 0 doesn't bounce, 1 bounces forever.
- `gravityFactor`: 0 floats, 1 falls normally.

Gravity itself is in the resource `PhysicsSettings`. Set `gravityUnitsPerSecondSquared` in a data asset, or change it in
code while the game runs. It points down the y axis, which is right for 3D. In 2D y grows downwards, so a 2D game that wants
things to fall needs a positive y there.

Set `ignoreZ` in `PhysicsSettings` for 2D games. Everything then stays in one plane.

## When things touch

`ContactEvents` tells you which bodies began or stopped touching in this tick. `PhysicsCasts` finds what a ray or a moving
shape would hit, for example to aim or to find the ground below a player.

## What to look out for

- A body that lies still falls asleep and costs almost nothing. It wakes up when something touches it.
- Physics runs in ticks of a fixed length, so a tower falls the same way on a slow and a fast computer.
- Very fast and very small bodies can pass through thin walls. Make the wall thicker.
