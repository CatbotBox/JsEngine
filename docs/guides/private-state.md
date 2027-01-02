# What only one player sees

What is in a player's bag, how much money they have, how far they are in a job: the server knows it, that player's page shows it, and
nobody else should be able to find it out. In an online game everything the server sends can be read by whoever receives it, so hiding
it on the screen is not enough.

## Write a private component

Write it like any other component and add one line:

```ts
export class JobProgress extends Component {
    public static readonly isPrivate = true;

    public coins: Int = 0;
    public job = "";
    public points: JobPoints[] = [];
}
```

Put it on the player's ghost on the server, the one with `GhostOwner`, and change it as you like. The page of the player who owns that
ghost gets the same component on the same entity, with the same values:

```ts
private readonly progress = this.createEntityQuery([JobProgress]);

public onUpdate(): void {
    this.progress.stream({read: {progress: JobProgress}}).forEach(({progress}) => this.show(progress.coins));
}
```

The other players get nothing. They don't even learn that it is there. The component can hold `boolean`, numbers, text, enums, and lists
and structs of these. It may not hold entities or assets. If it does, the server says so when it starts.

## When it is sent

The server looks at it ten times a second and sends only what is different: one field, or one place of a list. When nothing changed, it
sends nothing. That suits things that change now and then. Use `.replicated()` for what everybody may see, and for what changes all the
time, such as health in a fight.

A player who comes back after a lost connection gets all of it once. When another player gets the ghost, the first one's page empties its
copy, and the new owner gets what is there from then on.

Changes that a page makes to its copy stay on that page. Only the server decides. Ask it with a
[message](players-who-return.md#messages-with-a-limit-of-their-own) and let it answer.

Being private doesn't save a component. For that see [A world that stays](saved-worlds.md).
