import {createHash} from "crypto";
import {EntityQuery} from "../../../src/engine/core";
import type {World} from "../../../src/engine/core";
import {NetworkClient, NetworkId} from "../../../src/engine/network";
import {Velocity} from "../../../src/engine/motion";
import {Sprite} from "../../../src/engine/rendering/2d";
import type {SpriteImage} from "../../../src/engine/rendering/2d";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import {LocalPosition} from "../../../src/engine/translation";
import {expect, finishTest, log, recordConsole} from "../../support/integrationReport";
import {MAX_WAIT_FRAMES, startTanks} from "../../support/tanks/onlineTanks";
import type {TanksGame} from "../../support/tanks/onlineTanks";
import {startTanksServer} from "../../support/tanks/tanksServer";
import {ServerMode, TanksRun} from "../../../demo/tanks/generated/resources";
import {Crate} from "../../../demo/tanks/scripts/components";
import {ArenaFloor} from "../../../demo/tanks/scripts/look/lookComponents";

const NETWORK_SEED = 20261228;
const FRAME_MS = 1000 / 60;
const NETWORK_CONDITIONS = {oneWayLatencyMs: 20, jitterMs: 0, lossFraction: 0, retransmitDelayMs: 0};
const WINDOW = {widthPx: 640, heightPx: 384};
const PUSH_UNITS_PER_SECOND = 24;
const PUSHED_UNITS = 2;
const PUSH_FRAMES = 90;
const EARLIER_STAGE = 1;
const NO_IMAGE = "no image";
const CRATE_ROWS = {read: {id: NetworkId, position: LocalPosition, sprite: Sprite}};
const PUSHED_ROWS = {read: {id: NetworkId, position: LocalPosition}, write: {velocity: Velocity}};
const FLOOR_ROWS = {read: {sprite: Sprite}};

interface CrateView {
    readonly x: number;
    readonly y: number;
    readonly image: string;
}

function pixelsOf(image: SpriteImage | undefined): string {
    return image === undefined ? NO_IMAGE : createHash("sha1").update(image.rgba).digest("hex");
}

function cratesIn(world: World): Map<number, CrateView> {
    const crates = new Map<number, CrateView>();
    new EntityQuery(world, [Crate, NetworkId, LocalPosition, Sprite]).stream(CRATE_ROWS).forEach(({id, position, sprite}) => crates.set(id.id, {x: position.x, y: position.y, image: pixelsOf(sprite.image)}));
    return crates;
}

function pushCrates(world: World): void {
    let isRight = false;
    new EntityQuery(world, [Crate, NetworkId, LocalPosition, Velocity]).stream(PUSHED_ROWS).consume(({velocity}) => {
        isRight = !isRight;
        velocity.xUnitsPerSecond = isRight ? PUSH_UNITS_PER_SECOND : -PUSH_UNITS_PER_SECOND;
        velocity.yUnitsPerSecond = PUSH_UNITS_PER_SECOND;
    });
}

function floorIn(world: World): string {
    const floors: string[] = [];
    new EntityQuery(world, [ArenaFloor, Sprite]).stream(FLOOR_ROWS).forEach(({sprite}) => floors.push(pixelsOf(sprite.image)));
    return floors.join();
}

function imagesOf(crates: ReadonlyMap<number, CrateView>): string {
    return [...crates].sort(([a], [b]) => a - b).map(([id, {image}]) => `${id} ${image}`).join();
}

async function playElsewhere(game: TanksGame): Promise<void> {
    expect(await game.play(TanksRun.Campaign, EARLIER_STAGE) && await game.quitToTitle(), "a player leaves a solo run in another arena");
}

async function main(): Promise<void> {
    recordConsole();
    log("--- a player who joins after crates were pushed sees the same crates and buildings as one who played elsewhere before");
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: NETWORK_CONDITIONS}), server = await startTanksServer(network, ServerMode.Coop);
    const joined: TanksGame[] = [];
    const joinNow = async (): Promise<TanksGame> => {
        const others = [...joined], afterStep = (): void => {
            network.advance(FRAME_MS);
            server.world.step(FRAME_MS);
            for (const other of others) other.world.step(FRAME_MS);
        };
        const game = await startTanks({network, window: WINDOW, afterStep});
        if (joined.length === 0) await playElsewhere(game);
        game.world.resources.get(NetworkClient).connect(server.url);
        joined.push(game);
        expect(await game.playing(), `player ${joined.length} joins`);
        expect(await game.driver.runUntil(() => !floorIn(game.world).includes(NO_IMAGE) && cratesIn(game.world).size > 0, MAX_WAIT_FRAMES), "and sees the arena");
        return game;
    };
    const first = await joinNow(), placed = cratesIn(first.world);
    pushCrates(server.world);
    await first.driver.step(PUSH_FRAMES);
    const pushed = [...cratesIn(first.world)].filter(([id, {x, y}]) => Math.hypot(x - placed.get(id)!.x, y - placed.get(id)!.y) > PUSHED_UNITS);
    expect(pushed.length > 1, `${pushed.length} of ${placed.size} crates were pushed more than ${PUSHED_UNITS} units`);
    const late = await joinNow();
    await late.driver.step(PUSH_FRAMES);
    const seenFirst = cratesIn(first.world), seenLate = cratesIn(late.world);
    expect(new Set([...seenFirst.values()].map(({image}) => image)).size > 1, "the crates don't all look alike");
    expect(imagesOf(seenLate) === imagesOf(seenFirst), `each crate looks the same to both: ${[...seenLate].filter(([id, {image}]) => seenFirst.get(id)?.image !== image).length} differ`);
    expect(floorIn(late.world) === floorIn(first.world), "the ground and buildings look the same to both");
    for (const {world} of joined) world.stop();
    server.world.stop();
    finishTest("tanks shared looks integration test");
}

void main();
