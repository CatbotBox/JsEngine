# The command line

With `jsengine`, assistants and scripts read and change a project without the editor. The output is short on purpose: you get names
first, and the details of what you name. Here are the few commands to know and the cheapest way to do the common jobs.

Run it from the engine's folder as `bun run --silent jsengine <command>`, with `--project <folder>` when the project is somewhere
else. Without `--silent`, bun repeats the whole command first.

## Know these four

| Command | What it does |
| --- | --- |
| `jsengine inspect` | prints what a project holds and changes nothing |
| `jsengine data` | changes scenes, prefabs, data assets and blueprints, with the checks of the editor |
| `jsengine build --target terminal` | says what doesn't build, and writes nothing |
| `jsengine world` | runs the game in the background, so you can look at it and step it |

`jsengine help` has one line for every command. `jsengine help data` shows that command alone.

## The cheapest way for each job

Find out what is in a project:

```sh
jsengine inspect project
jsengine inspect schemas                    # the names of all component and resource types
```

Find an object and change one value:

```sh
jsengine inspect scene scenes/level1.scene.json --find marble
jsengine inspect scene scenes/level1.scene.json marble LocalPosition
jsengine data set scenes/level1.scene.json marble LocalPosition.xyz "[3, 1, 2]"
```

Learn the fields of two types, then add an object that has them:

```sh
jsengine inspect schemas Sprite Velocity
jsengine data create-entity scenes/main.scene.json Coin --components '{"Sprite": {}, "LocalPosition": {"xyz": [3, 1, 0]}}'
```

Change one number deep in a data asset:

```sh
jsengine inspect asset assets/config.asset.json --find apex
jsengine data set assets/config.asset.json jumpPads.apexUnits 2
```

Find out why something doesn't build:

```sh
jsengine generate                           # problems in blueprints and components
jsengine build --target terminal            # problems in code
```

Look at a running world. What you change there stays in the world, and the files keep what they had:

```sh
jsengine world start
jsengine world entities --find player
jsengine world step 60
jsengine world get player LocalPosition.xyz
jsengine world stop
```

Paint tiles, from one corner to the other, and look at the rows:

```sh
jsengine data paint scenes/cave.scene.json rock 4,5:8,6 "#"
jsengine inspect scene scenes/cave.scene.json rock TileMap.areas.0.rows.4-7
```

Change a blueprint. When the changed graph has a problem, you read it and the file stays as it was:

```sh
jsengine inspect blueprint blueprints/movement.blueprint.json
jsengine data set blueprints/movement.blueprint.json upStep.action jump
```

## What the output leaves out

- A long result becomes an overview. `(+12)` after a name means 12 more lines inside it. The last line says how to see them: name the
  part, use `--find`, or add `--full` for everything.
- An entity shows only the fields that differ from the defaults. Components with nothing changed share one line.
- In a tree, `like 5` means the same components as entity 5.
- `data` answers with what changed and what was there before. After an error nothing is saved.
- An error names the closest valid names. An error in the project's own code shows its message and the line;
  `JSENGINE_STACK=1` adds the whole stack.

## For scripts

`--json` prints one line of JSON. It is never cut, so name the part you need. Parts that say nothing are left out: an entity has `enabled`
only when it is disabled and `children` only when it has some.

Results go to stdout, problems to stderr. The exit code is 0 when it worked, 1 when something failed, and 2 when the command itself was
wrong, for example a name that doesn't exist.

`inspect` and `data` bring `generated/` up to date first. Add `--no-generate` when no code changed since the last time; it is faster.
