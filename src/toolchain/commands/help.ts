import {MAX_STEPS_PER_REQUEST} from "../../editor/editorProtocol";
import {DEFAULT_SHARE_HOST, DEFAULT_SHARE_PORT} from "../../editor/project/projectServerApi";
import {DEFAULT_GAME_SERVER_PORT} from "../../engine/project/projectTargets";
import {EXIT_SUCCESS} from "../cliArguments";
import type {CommandResult} from "./command";

export const USAGE = `jsengine <command> [options] (runs under bun)

  run       [--project <dir>] [--target web|window|terminal|server] [--backend cells|pixels|gpu]
            [--node]                            terminal and server only: runs the game under node instead of bun
            [--watch]                           terminal only
            [--join <url>]                      terminal only: joins the game server at that URL (ws://host:port)
            [--no-build]                        web and window only
            [--smoke] [--screenshot <png>]      window only
            [--smoke-steps <steps>]             window --smoke only: then clicks, types and captures by position, as edit --smoke-steps
            [--device-pixel-ratio <n>]          window --smoke only: changes the device pixel ratio while running, then checks the canvas refits
            [--port <n>]                        server only: overrides targets.server.port (default ${DEFAULT_GAME_SERVER_PORT}; 0 = any free port)
            --target server runs only projects whose manifest declares targets.server
  build     [--target web|window|terminal|editor] [--project <dir>]
            fails when a bundle uses a feature its target lacks; the terminal is checked, not written
            web and window write the project to dist/web/<folder name>/, its page from <dir>/web/index.html
            or made from the manifest; without --project, every sample project and the landing page
            [--prod]                            web only
            [--no-generate]                     web only: bundles generated/ as it is (jsengine serve regenerates it in-process first)
            [--simulate web|window|terminal] [--backend cells|pixels|gpu]
                                                editor only: the editor worker with that target's features and backend
            [--report json]                     the result as JSON on the last line
  build     --report bundles [--update-baseline]  every sample project bundle against tests/baselines/bundles.baseline.txt and its target's features
  package   --target window [--project <dir>] [--backend cells|pixels|gpu] [--no-build] [--no-zip]
            a desktop app of that project alone, named after the manifest's "name"
  generate  [--project <dir>] [--check | --print | --report json]
  serve     [--prod] [--no-build] [--no-coi]    dev server for the sample projects, on this computer only (PORT moves it from 8080)
            [--lan]                             --prod only: listens on every interface, so phones and other devices on the network can open it
            [--no-online]                       --prod only: without the online scores of the games that declare leaderboards, which
                                                --prod keeps in .jsengine/online/scores.sqlite of this checkout and shows to every player,
                                                and without the matches it runs for games with a server target
            [--online]                          dev server only: with those online scores and matches
            [--only-editor]                     --prod only: serves the editor's folder and nothing else, without games, scores and matches
            [--public-address <address>]        --prod only: the address visitors open when it differs from the Host header the server gets,
                                                e.g. https://games.example (also JSENGINE_PUBLIC_ADDRESS; several with commas)
            [--port <n>]                        instead of PORT
            [--online-data <folder>]            keeps the online scores in that folder instead (from the current folder)
  edit      [--project <dir>] [--target web|window|terminal] [--backend cells|pixels|gpu]
            [--no-build]                        web and window only
            [--smoke] [--screenshot <png>]      window only
            [--smoke-steps <steps>]             window --smoke only: then clicks, types and captures by position, e.g.
                                                "click:60,12;wait:500;key:Escape;type:text;double:220,690;shot:<png>"
            [--device-pixel-ratio <n>]          window --smoke only: changes the device pixel ratio while running, then checks the canvas refits
            [--nested-project <dir>]            the project an edited editor app (src/editor/app) opens (else its start screen)
            [--share] [--host <addr>] [--port <n>] [--share-builds]
                                                --share serves the project to editors on other machines from the start, behind
                                                one-use codes it prints: a pairing code for editors and a guest code for read-only
                                                guests; without it Start Sharing in the editor's Network panel does the same. Both
                                                listen on --host and --port (default ${DEFAULT_SHARE_HOST}:${DEFAULT_SHARE_PORT}); --share-builds lets
                                                editors build and package
            [--tls-cert <pem> --tls-key <pem>]  shares over HTTPS and WSS and prints the certificate's SHA-256 fingerprint
                                                (a certificate from mkcert or your own CA; none is generated here)
            [--connect <url>] [--code <code>]   terminal and window: edits the project another machine shares, pairing with its code;
                                                <url> may be the invitation the Network panel copies, which holds the code
            [--fingerprint <sha256>]            --connect https:// only: trusts the sharing editor's self-signed certificate
                                                with that fingerprint (browsers must trust the certificate themselves)
            --target terminal opens the editor in this terminal (cells, under bun), its project server in-process
  new       <dir> [--name <name>] [--template empty|2d|3d]
            makes a new project in <dir>, which must be empty or not exist yet: empty is a start scene with a
            camera; 2d adds a sprite, an input map and a script that moves it with the arrow keys or WASD; 3d adds
            a light, a cube and a script that spins it (default empty, name from the folder); links it to this
            checkout's engine packages when it lies outside it, and generates generated/
  link      [--project <dir>]                   points the project's package.json at this checkout's engine packages
            (link:), writes a tsconfig.json if it has none and runs bun install
  import    aseprite <json> [--project <dir>] [--out <path>] [--force]
            writes a .spriteanim.json from a sprite sheet JSON Aseprite exported (its frame tags become clips);
            <json> and --out resolve from the current folder and lie inside the project; without --out it goes
            next to the JSON as <json stem>.spriteanim.json; --force overwrites an existing file
  inspect   schemas [Type...] | systems [--backend cells|pixels] [--unordered] | project [--project <dir>]
            scene <file> [entity] | prefab <file> [entity] [--all] | asset <file> [field.path]
            [--json] [--no-generate]
            prints a project's data without changing it: schemas lists components, resources and named
            types (with Type names, their fields, kinds and defaults); systems starts the project headless and
            prints its update order, or with --unordered plays two seconds of it and prints the systems that
            use the same component data, one of them writing it, with no stated order between them; scene and
            prefab print the entity tree, or one entity's fields that differ from the schema defaults (--all:
            every field), the entity named or numbered; asset prints a data asset's fields or one field path
            (waves.enemies.0.prefab); project summarises the manifest.
            <file> resolves from the current folder, else from --project, and finds its project from there;
            --json prints one JSON document; --no-generate uses generated/ as it is
  data      set <file> <entity> <Type.key[.path]> <value> | set <file.asset.json> <field.path> <value>
            add-component <file> <entity> <Type> [fields] | remove-component <file> <entity> <Type>
            create-entity <file> <name> [--parent <entity>] [--index <n>] | destroy-entity <file> <entity>
            reparent <file> <entity> <new parent>|--root [--index <n>] | rename <file> <entity> <name>
            [--project <dir>] [--dry-run] [--json] [--no-generate]
            changes a scene, prefab or data asset the way the editor would and saves it in the editor's format:
            values are JSON (else a string) checked against the schema; entities are named or numbered as in
            inspect; a new entity takes the next free id; destroy-entity takes the descendants too and clears
            references to them; reparent keeps the world position and refuses cycles; --index places the entity
            among its siblings; edits inside a prefab instance update its overrides. Prints one line saying what
            changed (--json: one JSON document); --dry-run writes nothing
  scores    list [<game>] | remove <name> [<game>/<group>/<board>] | clear <game>/<group>/<board>
            [--online-data <folder>]
            the online scores jsengine serve keeps, also while it runs: list prints each board with its scores
            (place, name, score, details); remove deletes a player's scores, on one board or on all of them, with
            names compared as the server does ("mia" is "Mia"; quotes around a name with spaces), and the scores
            of the teams the player was in; "Mia, Tom" removes that team's scores only; clear empties a board;
            both say how many scores went
  world     start [--backend cells|pixels] [--scene <file>] | status | stop
            entities | get <entity> [Type[.key[.path]]] [--all] | set <entity> <Type.key[.path]> <value>
            step [count] | play | pause | edit
            [--project <dir>] [--json]
            a running world to query and drive: start builds the project as the editor does and runs its editor
            worker headless in a background bun process (one per project; its state file and log sit in the
            temp folder), starting in edit mode; status, entities, get and set read and change that world
            the way the editor's inspector does (entities by name or runtime id, values as in data set, get
            shows fields that differ from the defaults unless --all); step runs that many gameplay ticks
            (default 1, up to ${MAX_STEPS_PER_REQUEST}) and stays paused; play runs on, pause holds, edit stops play and restores
            the scene as it was before play or step; changes live in the world only, never in the files;
            stop ends the process
  toolchain-server                              answers editor build and generate requests, one JSON line each on stdin,
            with one reply record each on stdout, from a warm generator until stdin closes (the editor's project server runs it)
  help

Defaults: --target web; --backend from the manifest's "targets", else pixels on web and window, cells on the terminal; --simulate web.
edit draws the editor and the game with WebGPU, or pixels without it; --backend overrides that.
--project defaults to the current folder, which must hold jsengine.project.json; build --target web|window
without it builds the sample projects instead.`;

export async function helpCommand(): Promise<CommandResult> {
    console.log(USAGE);
    return EXIT_SUCCESS;
}
