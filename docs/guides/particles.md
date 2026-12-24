# Particles

Sparks, smoke, rain and debris are many small pictures that live for a moment. You describe them once, in a particle effect, and
then play that effect wherever something happens.

## Make an effect

An effect is a data asset of the type `ParticleEffect`. In the editor's Project panel, right-click a folder and choose **Create**,
**Data Asset**, **ParticleEffect**. The **Data Assets** panel then shows its values, and beside them the effect plays.

- A change shows at once, before you save it.
- **Pause** holds the particles, **Step** moves them on by one step of the game, and **Restart** begins again.
- The number under the buttons says how many particles live right now.
- An effect that is over starts again by itself.
- The editor shows at most 10,000 particles of a layer, so that a mistyped number doesn't stop it. A game shows them all.

An effect has layers, for example one for the flash and one for the smoke. These values say how many particles a layer makes:

| Value | What it says |
| --- | --- |
| `burst` | how many appear at the start |
| `perSecond` | how many follow in each second |
| `lifetimeMs` | how long one lives, between `min` and `max` |

A layer draws a picture (`image`), an animation (`frames`) or a shape in 3D (`mesh`). `start` gives the particles a place, a
direction and a speed, and `forces` pulls them down or slows them. `scaleOverLife` and `opacityOverLife` are curves over the life of
one particle, so you can let it shrink and fade.

## Let an entity play it

A `ParticleEmitter` plays an effect at the place of its entity:

```json
{
  "LocalPosition": {},
  "LocalToWorld": {},
  "ParticleEmitter": {
    "effect": {
      "path": "effects/smoke.asset.json"
    },
    "playing": true,
    "followed": false
  }
}
```

With `followed` the particles move along with the entity. Without it they stay where they appeared, as smoke behind a car does.

While you edit, nothing in the scene moves. Select an entity with an emitter and its particles play in the Scene view, with
**Restart**, **Pause** and **Step** in the lower right corner. They are only for you to look at: they are gone when you select
something else, and the scene file doesn't change.

## Play it from code

`burst` plays an effect once, at a place in the world:

```ts
particlesOf(this.world).burst(this.explosion, position.x, position.y);
```

## What to look out for

- `maxPerLayer` limits how many particles of one layer live at the same time. When there are more, the oldest ones go.
- `particlesOf(this.world).mostPerLayer` sets a limit for all effects at once, for example lower on a slow device. It has none at
  first.
- An effect with a `perSecond` above 0 never ends by itself. Set `playing` of its emitter to `false` to stop it.
- Particles are only drawn. They touch nothing, and a game on a server has none.
