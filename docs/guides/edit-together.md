# Edit a project together

Several people can work on one project at the same time. One of them has the project on their computer and shares it. The others
open it in their browser and need nothing else.

**Invite only people you trust with your computer.** An editor can change every file of the project, and some of that is code that
runs on your computer. The section [What editors can do](#what-editors-can-do) says more.

## Share your project

1. Open the project in the editor.
2. Open the **Network** panel. It shows the addresses under which others can reach your computer.
3. Press **Start Sharing**.

The panel now shows an address and two codes:

- The **editor code** lets one person change the project with you.
- The **guest code** lets one person look at it and play the game. A guest changes nothing in the project.

**Copy Invitation** copies the address with an editor code in it. Whoever opens that link is in. For a guest, send the address and
the guest code; the page asks for the code.

A code works once and for 10 minutes. After that the panel shows the next one. If a code went to the wrong person, press
**New Codes** and the old ones stop working.

You can also share from the start:

```sh
bun run jsengine edit --project ../my-game --share
```

The connection is not encrypted, so share only in a network you trust. If you have a certificate, `--tls-cert` and `--tls-key`
encrypt it. `--host` and `--port` choose where the others connect.

Always send the address from the panel. The address that the command prints for yourself has all your rights: keep it on your
computer and never lead it to others through a proxy.

## Work at the same time

Everybody sees the changes of the others at once. What somebody else has selected carries their colour: in the Hierarchy with
their initial, in the Scene view with an outline and their name. To hide the outlines, right-click the Scene tab and turn off
**Others' Selections**. The entry is also in the **Window** menu.

- Undo takes back only your own steps.
- Several people can paint the same [tile map](tile-maps.md). Undoing a stroke leaves the tiles that somebody else has painted over
  since.
- Everybody plays alone. While you play, the changes of the others wait and arrive when you stop.
- Changes are in the file when somebody saves the scene. After that nobody has to save it again.
- The Network panel lists who is there and has a chat.

## What editors can do

The code of a project mostly runs in the browser of whoever plays it, but not only there. These parts run on your computer, with
your rights:

- The game, when you run or edit it in the terminal, run it on a server or start it as a packaged program.
- Commands such as `jsengine build` and `jsengine inspect`, which load the project's components.
- Scripts in `package.json` that you start yourself.
- [Your own inspector controls](#changed-inspector-controls).

While you play a game that can host co-op, its code can also open the game's port on your computer. The Console says when a port
opens and when it closes, and **Stop** closes it.

So read what others changed before you run it, for example with `git diff`.

Editors can't start a build or a package on your computer, unless you share with `--share-builds`. They reach only the folder of the
project and not its `.git`, and a build refuses links that lead out of the folder.

Start `jsengine` from the folder of the engine. In a project's folder, bun first runs what the `bunfig.toml` there names.

## Changed inspector controls

A project can bring its own controls for the Inspector. They run inside your editor. When somebody else changed a file that goes
into them, your editor doesn't load them. It asks you first, and names who changed which files:

- **Load Controls** loads them. The editor asks again after the next change by somebody else.
- **No** shows the usual fields instead. The editor asks again when you open the project the next time.

Your own changes never ask. The editor remembers the changes of others in `~/.local/state/jsengine`, by the project's folder. If you
move the folder, it no longer knows about them.

## Stop

**Stop Sharing** ends it for everybody. If somebody is there, the editor asks first and says who has changes that are not saved.
Those changes stay in their own window, but they can't save them into your project any more.

- Closing your browser tab does not stop the sharing. `jsengine edit` goes on, and with it the sharing.
- When `jsengine edit` ends, the others only see that the server doesn't answer. Press **Stop Sharing** first, and they are told.
- After a restart nothing is shared until you press **Start Sharing** again. The others then need a new code.
