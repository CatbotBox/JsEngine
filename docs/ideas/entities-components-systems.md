# Entities, components and systems

A JsEngine game has no `Player` class with an `update` method. It is built from three things:

- An **entity** is a number. It stands for one thing in the game.
- A **component** is a piece of data on an entity, such as a position or a picture.
- A **system** is code that runs every tick, on all entities that have the components it asks for.

What an entity does follows from the components it has. There are `40`<!-- live: Flock.size --> sheep in this flock, and these two
components make them walk around and run away:

<!-- example: examples/flock 5:3 page#meadow -->
![White and orange sheep on a green field; the orange ones are not afraid](../images/flock.png)

<!-- code: examples/flock/scripts/sheep.ts#Wandering, Afraid live: Wandering.unitsPerSecond Afraid.distanceUnits Afraid.unitsPerSecond -->
```ts
export class Wandering extends Component {
    public unitsPerSecond = 4;
    public secondsToNextTurn = 0;
}

export class Afraid extends Component {
    public distanceUnits = 14;
    public unitsPerSecond = 30;
}
```

Move the pointer through the sheep: they run away from it, because they have the component `Afraid`. Click or tap, and the
sheep near that point lose the component and turn orange. Do it again, and they get it back.

## Components are data

A component has fields with a default value and no behaviour. The type of a field decides how it is saved in scenes and
what the editor shows for it. Numbers, strings, booleans, colours, pictures and other assets work.

A scene file stores the value of every field, also of those you never touched. When you change a default in a script or a
blueprint, components you add from then on start with the new value, and so does a field that a file doesn't have yet.
Components that are already in a scene or a prefab keep the value they have. To give one the new defaults, open the **⋮** menu
at the right of its name in the Inspector and choose **Reset**. It puts all of the component's fields back to their defaults,
and undo brings your values back. On a prefab instance, **Reset** also uses the defaults from the code. **Revert Prefab
Overrides** in the same menu puts the whole instance back to what its prefab has.

The sheep also have components that come with the engine: `LocalPosition`, `Velocity` and `Sprite`, which is their picture.

## Systems are behaviour

This system lets sheep walk around:

<!-- code: examples/flock/scripts/wandering.ts#WanderingSystem -->
```ts
export class WanderingSystem extends System {
    private readonly _wanderers = this.createEntityQuery([Wandering, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore() {
        return [MotionSystem];
    }

    onUpdate(): void {
        const seconds = this.world.time.deltaTimeMs / MS_PER_SECOND;
        const random = seededRandomOf(this.world, RANDOM_SEED);
        this._wanderers.stream({write: {wandering: Wandering, velocity: Velocity}}).forEach(({wandering, velocity}) => {
            wandering.secondsToNextTurn -= seconds;
            if (wandering.secondsToNextTurn > 0) return;
            const direction = random.next() * FULL_TURN_RAD;
            velocity.xUnitsPerSecond = Math.cos(direction) * wandering.unitsPerSecond;
            velocity.yUnitsPerSecond = Math.sin(direction) * wandering.unitsPerSecond;
            wandering.secondsToNextTurn = random.next() * LONGEST_WALK_SECONDS;
        });
    }
}
```

`createEntityQuery([Wandering, Velocity])` finds every entity that has both. `stream` walks over them. You say which
components you read and which you write, because the engine keeps track of what has changed.

The system doesn't move anything. It writes a `Velocity`, and the engine's `MotionSystem` moves everything that has one.
Systems don't call each other. They work together through the components they read and write.

A second system lets sheep run away. It asks for `Afraid`, so it never sees a sheep that doesn't have it:

<!-- code: examples/flock/scripts/fleeing.ts#FleeingSystem -->
```ts
export class FleeingSystem extends System {
    private readonly _afraid = this.createEntityQuery([Afraid, LocalPosition, Velocity]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter() {
        return [WanderingSystem, PointerInWorldSystem];
    }

    override updateBefore() {
        return [MotionSystem];
    }

    onUpdate(): void {
        const pointer = this.world.resources.get(PointerInWorld);
        this._afraid.stream({read: {afraid: Afraid, position: LocalPosition}, write: {velocity: Velocity}}).forEach(({afraid, position, velocity}) => {
            const x = position.x - pointer.x, y = position.y - pointer.y;
            const distance = Math.hypot(x, y);
            if (distance === 0 || distance > afraid.distanceUnits) return;
            velocity.xUnitsPerSecond = x / distance * afraid.unitsPerSecond;
            velocity.yUnitsPerSecond = y / distance * afraid.unitsPerSecond;
        });
    }
}
```

## Changing what an entity does

A sheep stops being afraid when its `Afraid` component is taken away. There is no flag to check:

<!-- code: examples/flock/scripts/whistling.ts#WhistlingSystem.onUpdate -->
```ts
onUpdate(): void {
    if (!this.world.resources.get(Input).buttonPressed(PointerButton.Left)) return;
    const pointer = this.world.resources.get(PointerInWorld);
    const commands = commandBufferOf(this.world);
    this._sheep.stream({read: {position: LocalPosition}, write: {sprite: Sprite}}, {includeEntity: true}).forEach(({entity, position, sprite}) => {
        if (Math.hypot(position.x - pointer.x, position.y - pointer.y) > HEARING_UNITS) return;
        if (this.world.entityManager.hasComponent(entity, Afraid)) {
            commands.removeComponent(entity, Afraid);
            sprite.tint = TAME_TINT;
        } else {
            commands.addComponent(entity, new Afraid());
            sprite.tint = AFRAID_TINT;
        }
    });
}
```

The change goes through a command buffer. Adding and removing components moves an entity to another place in memory, and
that must not happen while a system is walking over the entities. The buffer keeps the changes and makes them once the
system is done. Use it for `createEntity`, `destroyEntity`, `addComponent` and `removeComponent` inside a system.

Changing a field of a component you asked for with `write` needs no buffer.

## The order of systems

Systems run in the same order every tick. You decide the order only where it matters:

- `systemGroup()` puts a system into a group. Most game code belongs in `BeforeTranslationSystemGroup`: it runs after the
  input is read and before positions are turned into what is drawn.
- `updateAfter()` and `updateBefore()` name the systems that must have run, or must not have run yet.

`FleeingSystem` runs after `WanderingSystem`, so fear wins over walking. To see the order of your game:

```sh
bun run jsengine inspect systems --project docs/examples/flock
```

With `--unordered`, the same command prints the systems that touch the same data and have no order between them.

## Data that belongs to no entity

The position of the pointer is not on an entity. It is a resource, which the world has once:

<!-- code: examples/flock/scripts/pointerInWorld.ts#PointerInWorld -->
```ts
export class PointerInWorld extends Resource {
    public x = 0;
    public y = 0;
}
```

Read it with `this.world.resources.get(PointerInWorld)`. The engine's own resources work the same way: `Input` has the keys
and the pointer, and `PhysicsSettings` has the gravity.

## If you know Unity

This is closer to Unity's DOTS than to its GameObjects. A `MonoBehaviour` is split in two here: its fields become a
component and its `Update` becomes a system. The rest of the words mean the same.
