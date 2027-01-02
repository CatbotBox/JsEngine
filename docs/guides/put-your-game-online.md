# Put your game online

A game becomes a website: a folder with a page in it that plays the game. Put that folder on a web host and send people the address.
There are two ways to make it, and the game plays the same either way.

## From the editor on a website

1. Save your scenes. The website holds the game as it was last saved.
2. Choose **File > Export Game as a Website…**. Your browser then saves a zip, such as `my-game-website.zip`.

The editor lists what went wrong, with the file and the line, when the game can't be built. A project that somebody else gave you
has to be allowed to run its code first, with **File > Run This Project's Code…**.

## From your own computer

```sh
bun run jsengine build --target web --prod --project ../my-game
```

The folder is `dist/web-prod/my-game`. A project that shows other projects inside itself can only be built this way.

## Put it on a host

**itch.io**: make a new project of the kind *HTML* and upload the zip as it is. Tick **This file will be played in the browser**.
Tick **SharedArrayBuffer support** as well: the game then uses several processor cores. Without it the game runs on one.

**GitHub Pages**: unpack the zip, put the files into a repository and turn on Pages in its settings. Add them with
`git add --all`. The zip has files and folders that start with a dot, and your computer may hide them. The game needs them.
A player's first visit may run on one processor core. Later visits use several.

**Cloudflare Pages and Netlify**: unpack the zip and upload the folder. They read its file `_headers`, which turns on the use of
several processor cores from the first visit.

**Any other host**: unpack the zip into a folder of the site. The page finds its files wherever that folder is, so several games can
be next to each other. The address has to start with `https://`. Without that the game has no WebGPU and runs on one core, and a
phone doesn't offer to install it.

Opening `index.html` from your own disk shows no game, because browsers don't let such a page load its scripts.

## What a plain host can't do

Online scores, quick play and network games need the server that comes with the engine. The rest of the game works without them, and
the export tells you when it leaves one out. [Serve games to friends](serve-to-friends.md) shows how to run that server.

A game for the desktop is made by the engine on your own computer, with `jsengine package --target window`.
