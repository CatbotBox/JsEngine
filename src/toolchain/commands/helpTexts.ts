import {MAX_STEPS_PER_REQUEST} from "../../editor/editorProtocol";
import {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT} from "../../editor/project/projectServerApi";
import {DEFAULT_GAME_SERVER_PORT} from "../../engine/project/projectTargets";

export interface CommandHelp {
    readonly summary: string;
    readonly text: string;
}

const HELP = {
    inspect: {
        summary: "print a project's systems, types, scenes, assets and blueprints, whole or one part",
        text: `jsengine inspect <what> [--project <dir>] [--full] [--json] [--no-generate]
  project                              the manifest and the files of the project
  schemas                              the names of every component and resource type, by category
  schemas <Type|category|text> ...     fields, kinds and defaults of a type; else the types in a category or with that text
  scene|prefab <file> [--find <text>]  the entity tree, or only entities with that text in their name or components
  scene|prefab <file> <entity> [Type[.key[.path]]]
                                       an entity (name or id): fields that differ from the defaults; or one part of it
  asset <file> [field.path]            a data asset, or one part of it: waves.enemies.0.prefab, waves.enemies.0-4
  asset <file> --find <text>           the paths and values of fields with that text in their path or value
  blueprint <file> [node]              the nodes with their values and links, or one node
  systems [--find <text>] [--backend cells|pixels]
                                       starts the project without a window and prints its update order
  systems --unordered                  plays two seconds and prints systems that share data without a stated order
Long output shows an overview, where (+n) counts the lines left out; name a part, or add --full for everything.
--json prints one line of JSON and is never cut. --no-generate uses generated/ as it is (faster).
<file> resolves from the current folder, else from --project.`,
    },
    data: {
        summary: "change scenes, prefabs, data assets and blueprints, checked as in the editor",
        text: `jsengine data <operation> ... [--project <dir>] [--dry-run] [--json] [--no-generate]
  set <file> <entity> <Type.key[.path]> <value> [<Type.key> <value> ...]
  set <file.asset.json> <field.path> <value> [...]
  set <file.blueprint.json> <node>.<key>|variables.<name> <value> [...]
  create-entity <file> <name> [--components '{"Type": {"key": value}}'] [--parent <entity>] [--index <n>]
  add-component <file> <entity> <Type> ['{"key": value}']
  remove-component <file> <entity> <Type>
  paint <file> <entity> <column,row>[:<column,row>] <tile>    a tile's letter or name, . for empty
  reparent <file> <entity> <new parent>|--root [--index <n>]
  rename <file> <entity> <name>
  destroy-entity <file> <entity>                              with everything below it
Values are JSON, else a string. Entities are named or numbered. Prints what changed and what it was before;
nothing is saved after an error. --dry-run writes nothing. --index places an entity among its siblings.
reparent keeps the world position. Edits in a prefab instance update its overrides.`,
    },
    world: {
        summary: "start a running world without a window, look at it, change it and step it",
        text: `jsengine world <operation> [--project <dir>] [--json]
  start [--backend cells|pixels] [--scene <file>]   builds the project and runs it in the background, in edit mode
  entities [--find <text>] [--full]                 the entity tree, or only entities with that text
  get <entity> [Type[.key[.path]]] [--full]         fields that differ from the defaults, or one part
  set <entity> <Type.key[.path]> <value>            changes the world only, never the files
  step [count]                                      runs gameplay ticks (1 to ${MAX_STEPS_PER_REQUEST}), then pauses
  play | pause | edit                               edit restores the scene as it was before play
  status | stop                                     status --json names the log file
One world per project. Entities are given by name or runtime id.`,
    },
    generate: {
        summary: "write generated/, and report problems in blueprints and components",
        text: `jsengine generate [--project <dir>] [--check | --print | --report json]
  --check changes nothing and fails when a file is outdated; --print prints the files' text (long).`,
    },
    build: {
        summary: "bundle a project and report what does not build",
        text: `jsengine build [--target web|window|terminal|editor] [--project <dir>]
  --target terminal is the quickest check: it bundles the game and writes nothing. A bundle that uses a feature
  its target lacks fails. web and window write to dist/web/<folder name>/; the page is <dir>/web/index.html, or
  made from the manifest. Without --project they build every sample project and the landing page.
  --report json                                     the result as JSON on the last line
  --prod, --no-generate                             web only
  --files                                           web and window: lists every file with its size
  --simulate web|window|terminal [--backend cells|pixels|gpu]    editor only: that target's features and backend
  --report bundles [--update-baseline]              every sample against tests/baselines/bundles.baseline.txt`,
    },
    run: {
        summary: "run a game in a browser, a window, the terminal or as a server",
        text: `jsengine run [--project <dir>] [--target web|window|terminal|server] [--backend cells|pixels|gpu]
  --node                       terminal and server: runs the game under node instead of bun
  --watch                      terminal: starts again when a file changes
  --join <url>                 terminal: joins the game server at that URL (ws://host:port)
  --port <n>                   server: overrides targets.server.port (default ${DEFAULT_GAME_SERVER_PORT}; 0 = any free port)
  --no-build                   web and window: uses the last build
  --smoke [--screenshot <png>] window: starts, checks and ends
  --smoke-steps <steps>        window --smoke: clicks, types and captures by position, as edit --smoke-steps
  --device-pixel-ratio <n>     window --smoke: changes the ratio while running and checks the canvas refits
  --target server needs targets.server in the manifest.`,
    },
    edit: {
        summary: "open the editor in a browser, a window or the terminal; share it or join one",
        text: `jsengine edit [--project <dir>] [--target web|window|terminal] [--backend cells|pixels|gpu]
  --no-build                   web and window: uses the last build
  --share [--host <addr>] [--port <n>] [--share-builds]
                               shares the project from the start and prints one-use codes, one for editors and one for
                               read-only guests (default ${DEFAULT_SHARE_HOST}:${DEFAULT_SHARE_PORT}); --share-builds lets editors build and package
  --tls-cert <pem> --tls-key <pem>    shares over HTTPS and WSS and prints the certificate's SHA-256 fingerprint
  --connect <url> [--code <code>]     terminal and window: edits a shared project; <url> may be the invitation
  --fingerprint <sha256>              --connect https:// only: trusts the self-signed certificate with that fingerprint
  --nested-project <dir>       the project an edited editor app (src/editor/app) opens
  --smoke [--screenshot <png>] window: starts, checks and ends
  --smoke-steps <steps>        window --smoke, e.g. "click:60,12;wait:500;key:Escape;type:text;double:220,690;shot:<png>"
  --device-pixel-ratio <n>     window --smoke: changes the ratio while running and checks the canvas refits
  Draws with WebGPU, or pixels without it; --backend overrides that. --target terminal runs in this terminal.`,
    },
    new: {
        summary: "make a new project",
        text: `jsengine new <dir> [--name <name>] [--template empty|2d|3d]
  <dir> must be empty or not exist yet. empty: a start scene with a camera; 2d adds a sprite the arrow keys and
  WASD move; 3d adds a light and a spinning cube. Default: empty, named after the folder.`,
    },
    link: {
        summary: "point a project outside this checkout at these engine packages",
        text: `jsengine link [--project <dir>]
  Points package.json at this checkout's engine packages, writes a tsconfig.json if there is none, runs bun install.`,
    },
    import: {
        summary: "make a sprite animation from an Aseprite export",
        text: `jsengine import aseprite <json> [--project <dir>] [--out <path>] [--force]
  Writes <json stem>.spriteanim.json next to the JSON; its frame tags become clips. Both paths lie inside the
  project. --force overwrites.`,
    },
    package: {
        summary: "make a desktop app of a project",
        text: "jsengine package --target window [--project <dir>] [--backend cells|pixels|gpu] [--no-build] [--no-zip]",
    },
    serve: {
        summary: "serve the sample projects, or the production site with scores and matches",
        text: `jsengine serve [--prod] [--port <n>] [--no-build] [--no-coi]
  On this computer only, at PORT or 8080.
  --online                     dev server: with online scores and matches
  --prod                       the production build, with the scores (.jsengine/online/scores.sqlite) and matches
  --no-online                  --prod: without them
  --lan                        --prod: other devices on the network can open it
  --only-editor                --prod: the editor's folder and nothing else
  --public-address <address>   --prod: the address visitors open when it differs from the Host header, e.g.
                               https://games.example (also JSENGINE_PUBLIC_ADDRESS; several with commas)
  --online-data <folder>       keeps the scores in that folder`,
    },
    scores: {
        summary: "list and remove the online scores that serve keeps",
        text: `jsengine scores list [<game>] [--full] | remove <name> [<game>/<group>/<board>] | clear <game>/<group>/<board>
  [--online-data <folder>]
  Works while serve runs. remove takes the scores of a player and of the player's teams, on one board or all;
  "Mia, Tom" removes that team's scores only; clear empties a board.`,
    },
    online: {
        summary: "look at the lasting worlds of the running site, and restart or stop them",
        text: `jsengine online [status] [<game>] [--json] | restart [<game>] [--in <seconds>] | stop [<game>] [--in <seconds>]
  [--online-data <folder>]
  Asks the site that serve runs on this computer. status fails when a world doesn't run, save or keep up.
  --in tells the players first and waits. Both save the world; stop leaves it stopped until the site starts again.`,
    },
    "toolchain-server": {
        summary: "answer the editor's build and generate requests on stdin",
        text: "jsengine toolchain-server\n  One JSON line for each request on stdin, one reply line on stdout, until stdin closes.",
    },
} as const satisfies Readonly<Record<string, CommandHelp>>;

export type CommandName = keyof typeof HELP;

export const COMMAND_HELP: Readonly<Record<CommandName, CommandHelp>> = HELP;
export const COMMAND_NAMES = Object.keys(HELP) as readonly CommandName[];

export function isCommandName(name: string): name is CommandName {
    return Object.hasOwn(HELP, name);
}

export const COMMON_JOBS = `Common jobs (--no-generate is faster when no code changed):
  what is in a project      inspect project; inspect schemas
  find and change a value   inspect scene <file> --find <text>; data set <file> <entity> Type.key <value>
  a number in a data asset  inspect asset <file> --find <text>; data set <file> <field.path> <value>
  add an object             inspect schemas <Type>; data create-entity <file> <name> --components '{"Type": {}}'
  why it does not build     generate; build --target terminal
  a running world           world start; world entities --find <text>; world get|set; world step 60; world stop`;
