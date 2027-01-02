# Sprites and animation

A sprite is a picture on an entity. An animation shows several pictures one after the other.

<!-- example: examples/figure#walk -->
![A small figure with a yellow hat walks over a meadow](../images/figure-walk.png)

This is the walk. It has eight pictures, and each one stays for `100`<!-- live: SpriteAnimationClip.frameMs>=1 --> milliseconds. A
longer time makes the walk slower. Change it, or press `Loop` to try the other ways to play it:

<!-- code: examples/figure/sprites/figure.spriteanim.json#/clips/0 live: SpriteAnimationClip.frameMs>=1 SpriteAnimationClip.loop -->
```json
{
  "name": "walk",
  "frames": [0, 1, 2, 3, 4, 5, 6, 7],
  "frameMs": 100,
  "loop": "Loop"
}
```

## Give an entity a picture

An entity shows a picture when it has a `Sprite` and a place. The picture is a PNG file:

```json
{
  "LocalPosition": {},
  "LocalToWorld": {},
  "Sprite": {
    "image": {
      "path": "sprites/figure.png"
    }
  }
}
```

A small file beside the picture says how large it is in the world. Two pixels of the figure are one unit:

<!-- code: examples/figure/sprites/figure.png.sprite.json -->
```json
{
  "format": "jsengine-sprite-image",
  "version": 1,
  "pixelsPerUnit": 2
}
```

`Sprite` also has a `tint`, a colour the picture is multiplied with, and an `opacity` from 0 to 1.

## Who stands in front

In a game seen from above at an angle, whoever stands farther down the screen is in front. Give everything that stands a `SpriteFoot`
and the same depth, the third number of its position:

```json
{
  "SpriteFoot": {
    "belowUnits": 1.75
  }
}
```

`belowUnits` says how far the foot is below the middle of the picture. Of two such sprites the one with the lower foot is drawn in front,
and of two at the same height the right one. Sprites at a depth that differs by more than a sixteenth of a unit stay in the order of
their depths.

## Put the pictures on one sheet

All pictures of the figure are in one PNG file, in rows, and all have the same size. The animation file says how large one is:

<!-- code: examples/figure/sprites/figure.spriteanim.json#/source -->
```json
{
  "sheet": "sprites/figure.png",
  "frameWidth": 28,
  "frameHeight": 36
}
```

The pictures are counted from the upper left, row by row, beginning with 0. A clip is a list of such numbers with a name. You can use a
picture twice, or in another order. With `flipX` a clip is mirrored, so you draw the walk to the right and get the walk to the left for
nothing.

## Play a clip

`SpriteAnimator` plays a clip of an animation file. It puts the right picture into the `Sprite` in each tick:

<!-- example: examples/figure#walk -->
![The figure in the middle of a step](../images/figure-step.png)

<!-- code: examples/figure/scenes/walk.scene.json#/entities/0/components keys: SpriteAnimator live: SpriteAnimator.speed SpriteAnimator.playing -->
```json
{
  "SpriteAnimator": {
    "animation": {
      "path": "sprites/figure.spriteanim.json"
    },
    "clip": "walk",
    "speed": 1,
    "playing": true
  }
}
```

`speed` makes this one entity faster or slower and leaves the file alone. At 2 it walks twice as fast, and below zero it walks
backwards.

The meadow moves `12`<!-- live: Stride.unitsPerLoop --> units while the walk plays once. If the ground is faster or slower than the
feet, the figure seems to slide.

## Loop, once, back and forth

`loop` says what happens after the last picture:

<!-- example: examples/figure#clips -->
![Three figures: one waves, one walks, one jumps](../images/figure-clips.png)

| Value | After the last picture | Used here for |
| --- | --- | --- |
| `Loop` | starts at the first one again | walking |
| `Once` | stops there | jumping |
| `PingPong` | goes back to the first one, then forward again | waving |

The jump stands still when it is over. **Play all three again**<!-- press: playAgain -->, or change how the jump is played:

<!-- code: examples/figure/sprites/figure.spriteanim.json#/clips/2 live: SpriteAnimationClip.frameMs>=1 SpriteAnimationClip.loop -->
```json
{
  "name": "jump",
  "frames": [11, 12, 13],
  "frameMs": 250,
  "loop": "Once"
}
```

From code you start a clip with `play`. Without `restart`, nothing happens when the clip is already playing, so you can call it in
every tick:

<!-- code: examples/figure/scripts/playAgain.ts#PlayAgainSystem.onUpdate -->
```ts
onUpdate(): void {
    if (!this.world.resources.get(Input).actionPressed(this._actions.playAgain)) return;
    this._figures.stream({write: {animator: SpriteAnimator}}).forEach(({animator}) => {
        animator.play(animator.clip, {restart: true});
    });
}
```

## What to look out for

- An entity with a `SpriteAnimator` needs a `Sprite` too. If it has none, the game stops with an error that says so.
- If you draw in Aseprite, a program for pixel art, you don't have to write the animation file yourself. Export a sheet with its JSON file,
  and `bun run jsengine import aseprite` makes the animation file from it. Its tags become clips.
