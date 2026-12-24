# 3D, light and materials

A thing in 3D has a shape and a colour. How it looks depends on the light. In this scene the only strong light is the lamp.

<!-- example: examples/light#lamp -->
![A small lamp between a ball, a box, a cone and a ring](../images/light-lamp.png)

Click, tap or drag to move the lamp, or use the arrow keys. You can also change its light:

<!-- code: examples/light/scenes/lamp.scene.json#/entities/0/components keys: PointLight live: PointLight.range PointLight.color PointLight.intensity PointLight.castsShadows -->
```json
{
  "PointLight": {
    "range": 10,
    "color": "#ffd98a",
    "intensity": 1.5,
    "castsShadows": true
  }
}
```

`range` is how many units the light reaches. `intensity` is its strength.

## Put a shape into the world

A shape is called a mesh. An entity shows one when it has a `RenderMesh` and a place. This is the cone:

<!-- code: examples/light/scenes/lamp.scene.json#/entities/6/components keys: LocalPosition RenderMesh -->
```json
{
  "LocalPosition": {
    "xyz": [1.9, 0, 2.3]
  },
  "RenderMesh": {
    "mesh": {
      "path": "models/cone.obj"
    },
    "color": "#ff6fa8"
  }
}
```

The mesh is an OBJ file, which every 3D program can write. For a simple box you need no file: use `builtin:cube`.

In 3D, x goes to the right, y goes up and z goes away from you. The camera is an entity like any other. `FieldOfView` says how wide
it looks.

## The sun and the sky

A `DirectionalLight` shines on everything from the same side, as the sun does. An `AmbientLight` comes from everywhere, so what lies
in the shade isn't black.

<!-- example: examples/light#sun -->
![A ball, a box, a cone and a ring with long shadows](../images/light-sun.png)

The sun stands `28`<!-- live: Sun.heightDegrees --> degrees high. It shines in the direction of
`65`<!-- live: Sun.directionDegrees --> degrees: 0 is away from you, and 90 is to the right.

<!-- code: examples/light/scenes/sun.scene.json#/entities/0/components keys: DirectionalLight live: DirectionalLight.color DirectionalLight.intensity DirectionalLight.castsShadows -->
```json
{
  "DirectionalLight": {
    "color": "#fff1cf",
    "intensity": 1,
    "castsShadows": true
  }
}
```

<!-- code: examples/light/scenes/sun.scene.json#/entities/1/components keys: AmbientLight live: AmbientLight.color AmbientLight.intensity -->
```json
{
  "AmbientLight": {
    "color": "#bfe3ff",
    "intensity": 0.45
  }
}
```

A light has no field for its direction. It shines where its entity looks. `Sun` is a component of this example, and its system turns the
entity:

<!-- code: examples/light/scripts/sun.ts#SunSystem.onUpdate -->
```ts
onUpdate(): void {
    this._suns.stream({read: {sun: Sun}, write: {rotation: LocalRotation}})
        .forEach(({sun, rotation}) => {
            const angles = Vec3.alloc(sun.heightDegrees, sun.directionDegrees, 0);
            rotation.xyzw = Quaternions.eulerToQuat(angles, "YXZ", IN_DEGREES);
        });
}
```

There are more kinds. A `SpotLight` makes a cone, like a torch. A `HemisphereLight` has one colour from above and another one from
below.

## Materials

A material says what a surface is like. These five boxes have the same shape:

<!-- example: examples/light#materials -->
![Five boxes: matt, shiny, glowing, with dots, and with pink dots](../images/light-materials.png)

The materials are in an MTL file beside the OBJ file. 3D programs write it too. This is the shiny one:

```
newmtl Shiny
Kd 1 0.46 0.2
Ks 1 1 1
Ns 30
```

| Line | What it says |
| --- | --- |
| `Kd` | the colour, as red, green and blue from 0 to 1 |
| `Ks` and `Ns` | the colour of the bright spot, and how small and sharp it is |
| `Ke` | light that comes from the surface itself, so it is bright in the dark |
| `map_Kd` | a picture that is laid around the shape |

The colour in `RenderMesh` is multiplied with the material. White changes nothing. Pick another colour here, and all five boxes take it,
each in its own way:

<!-- code: examples/light/scenes/materials.scene.json#/entities/1/components keys: RenderMesh Turning live: RenderMesh.color Turning.degreesPerSecond -->
```json
{
  "RenderMesh": {
    "mesh": {
      "path": "models/shiny.obj"
    },
    "color": "#ffffff"
  },
  "Turning": {
    "degreesPerSecond": 20
  }
}
```

The last box was pink from the start. It uses the same files as the one beside it.

## What to look out for

- Shadows are only drawn when the graphics card draws the game. When it is drawn as pixels or as text, everything else is the same, but
  there are no shadows.
- A `PointLight` casts no shadows until you set `castsShadows`, because each one costs time in every frame. The sun does it by itself.
- A light needs something to shine on. A flat floor made of two triangles shows a lamp badly when the game is drawn as pixels or text:
  there the light is worked out at the corners. Give the floor more corners.
