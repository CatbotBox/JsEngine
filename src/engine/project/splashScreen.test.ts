import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import type {ImageDecoderEntry} from "../assets/image/decodedImage";
import {Component, NetworkRoles, System, World} from "../core";
import {Input, Key, NO_MODIFIERS} from "../input";
import {LOCAL_POSITION_SCHEMA_ENTRY} from "../translation/schemas";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION} from "../scene";
import {serializeSpriteImageSidecar, spriteImageSidecarPathOf} from "../rendering/2d/spriteImageSidecar";
import {UiImage} from "../ui/node/uiImage";
import {UiSize} from "../ui/node/uiSize";
import {UiText} from "../ui/node/uiText";
import {DEFAULT_SPLASH_DURATION_MS, NO_SPLASH} from "./projectSplash";
import type {ProjectSplash} from "./projectSplash";
import {showProjectSplash, SplashScreenPlayback, SplashScreenSystem} from "./splashScreen";
import {ENGINE_CREDIT_TEXT} from "./splashScreenContent";
import {startGame} from "./startGame";
import type {GameOptions, GameSplash} from "./startGameTypes";

const START_SCENE = "scenes/start.scene.json";
const START_TEXT = JSON.stringify({
    format: SCENE_DOCUMENT_FORMAT,
    version: SCENE_DOCUMENT_VERSION,
    entities: [{id: 1, name: "Start", enabled: true, components: {LocalPosition: {xyz: [0, 0, 0]}}}],
});
const STEP_MS = 100;
const STEPS_BEFORE_END = DEFAULT_SPLASH_DURATION_MS / STEP_MS - 1;
const CREDIT: ProjectSplash = {durationMs: DEFAULT_SPLASH_DURATION_MS, skippable: true};
const UNSKIPPABLE: ProjectSplash = {...CREDIT, skippable: false};
const BIG_IMAGE_PATH = "art/big.splashtest";
const BIG_IMAGE_SIDE_PX = 120;
const BIG_IMAGE_SIDECAR_PATH = spriteImageSidecarPathOf(BIG_IMAGE_PATH);
const FINE_PIXELS_PER_UNIT = 10;
const FITTED_WIDTH = 36;
const FITTED_HEIGHT = 18;
const RGBA_BYTES = 4;
const SPLASH_NAMES = ["splashCamera", "splashContent", "splashContent", "splashScreen"];
const BIG_DECODER: ImageDecoderEntry = {
    extensions: [".splashtest"],
    decode: () => ({width: BIG_IMAGE_SIDE_PX, height: BIG_IMAGE_SIDE_PX, rgba: new Uint8Array(BIG_IMAGE_SIDE_PX * BIG_IMAGE_SIDE_PX * RGBA_BYTES)}),
};

const steps: string[] = [];

class RecordingSystem extends System {
    protected onCreate(): void {
        steps.push("create");
    }

    public onUpdate(): void {
    }
}

function shown(settings: ProjectSplash): GameSplash {
    return {settings, show: showProjectSplash};
}

function projectWorld(files: Readonly<Record<string, string>> = {}): World {
    steps.length = 0;
    return new World({platform: new MemoryPlatform({files: {[START_SCENE]: START_TEXT, [BIG_IMAGE_PATH]: "", ...files}})});
}

function options(extra: Partial<GameOptions> = {}): GameOptions {
    return {
        schemas: [LOCAL_POSITION_SCHEMA_ENTRY],
        systems: [RecordingSystem],
        startScene: START_SCENE,
        preload: async paths => {
            steps.push(`preload ${paths.join(",")}`);
        },
        ...extra,
    };
}

function entityNames(world: World): (string | undefined)[] {
    return [...world.entities()].map(entity => world.entityManager.nameOf(entity));
}

function splashNames(world: World): (string | undefined)[] {
    return entityNames(world).filter(name => name?.startsWith("splash") === true).sort();
}

function componentsOf<T extends Component>(world: World, type: new () => T): T[] {
    return [...world.entities()].flatMap(entity => {
        const component = world.entityManager.getComponent<T>(entity, type);
        return component === undefined ? [] : [component];
    });
}

function stepTimes(world: World, count: number): void {
    for (let step = 0; step < count; step++) world.step(STEP_MS);
}

function settled(): Promise<void> {
    return new Promise(resolve => setTimeout(resolve));
}

async function failureOf(promise: Promise<unknown>): Promise<string> {
    try {
        await promise;
    } catch (error) {
        return error instanceof Error ? error.message : String(error);
    }
    return "(no error)";
}

interface HostReadiness {
    readonly ready: Promise<void>;
    finish(): void;
}

function hostReadiness(): HostReadiness {
    let finish = (): void => undefined;
    const ready = new Promise<void>(resolve => finish = resolve);
    return {ready, finish};
}

function pressKey(world: World): void {
    world.resources.getOrCreate(Input).enqueue({type: "keyDown", key: Key.Space, repeat: false, ...NO_MODIFIERS});
}

describe("the splash screen", () => {
    test("shows the credit once startGame resolves, holds the systems and the start scene back for its duration, then starts them and leaves nothing behind", async () => {
        const world = projectWorld();
        const game = await startGame(world, options({splash: shown(CREDIT)}));
        expect([game.startScene, game.scenes.active(), splashNames(world)]).toEqual([undefined, undefined, SPLASH_NAMES]);
        expect(componentsOf(world, UiText).map(text => text.text)).toEqual([ENGINE_CREDIT_TEXT]);
        expect(steps).toEqual([`preload ${START_SCENE}`]);
        stepTimes(world, STEPS_BEFORE_END);
        await settled();
        expect([game.scenes.active(), steps.includes("create")]).toEqual([undefined, false]);
        stepTimes(world, 1);
        const startScene = await game.startSceneLoaded;
        expect([startScene?.path, game.scenes.active()]).toEqual([START_SCENE, startScene]);
        expect(steps).toEqual([`preload ${START_SCENE}`, "create", `preload ${START_SCENE}`]);
        expect([splashNames(world), world.hasSystem(SplashScreenSystem), world.resources.tryGet(SplashScreenPlayback)]).toEqual([[], false, undefined]);
    });

    test("a fresh key press ends a skippable splash early", async () => {
        const world = projectWorld();
        const game = await startGame(world, options({splash: shown(CREDIT)}));
        pressKey(world);
        stepTimes(world, 1);
        expect((await game.startSceneLoaded)?.path).toBe(START_SCENE);
        expect(splashNames(world)).toEqual([]);
    });

    test("a key press does not end an unskippable splash", async () => {
        const world = projectWorld();
        const game = await startGame(world, options({splash: shown(UNSKIPPABLE)}));
        pressKey(world);
        stepTimes(world, 1);
        await settled();
        expect([game.scenes.active(), splashNames(world)]).toEqual([undefined, SPLASH_NAMES]);
        stepTimes(world, STEPS_BEFORE_END);
        expect((await game.startSceneLoaded)?.path).toBe(START_SCENE);
    });

    test("no splash setting, the host turning it off or a server-only world start the game at once", async () => {
        const starts: readonly Partial<GameOptions>[] = [{}, {splash: NO_SPLASH}, {splash: shown(CREDIT), networkRoles: NetworkRoles.Server}];
        for (const extra of starts) {
            const world = projectWorld();
            const game = await startGame(world, options(extra));
            expect([game.startScene?.path, await game.startSceneLoaded, splashNames(world)]).toEqual([START_SCENE, game.startScene, []]);
            expect(steps).toEqual(["create", `preload ${START_SCENE}`]);
        }
    });

    test("without a splash, the game waits for the host to be ready before it creates its systems or loads anything", async () => {
        const world = projectWorld();
        const host = hostReadiness();
        let started = false;
        const game = startGame(world, options({ready: host.ready})).then(game => {
            started = true;
            return game;
        });
        await settled();
        expect([started, steps]).toEqual([false, []]);
        host.finish();
        expect([(await game).startScene?.path, (await game).splashShown]).toEqual([START_SCENE, false]);
        expect(steps).toEqual(["create", `preload ${START_SCENE}`]);
    });

    test("a splash shows before the host is ready, and the game starts once both its duration has passed and the host is ready", async () => {
        const hostLast = projectWorld();
        const lateHost = hostReadiness();
        const waiting = await startGame(hostLast, options({splash: shown(CREDIT), ready: lateHost.ready}));
        expect([waiting.splashShown, splashNames(hostLast)]).toEqual([true, SPLASH_NAMES]);
        stepTimes(hostLast, STEPS_BEFORE_END + 1);
        await settled();
        expect([waiting.scenes.active(), steps.includes("create"), splashNames(hostLast)]).toEqual([undefined, false, SPLASH_NAMES]);
        lateHost.finish();
        expect((await waiting.startSceneLoaded)?.path).toBe(START_SCENE);
        expect(splashNames(hostLast)).toEqual([]);

        const durationLast = projectWorld();
        const earlyHost = hostReadiness();
        const timed = await startGame(durationLast, options({splash: shown(CREDIT), ready: earlyHost.ready}));
        earlyHost.finish();
        stepTimes(durationLast, STEPS_BEFORE_END);
        await settled();
        expect([timed.scenes.active(), steps.includes("create")]).toEqual([undefined, false]);
        stepTimes(durationLast, 1);
        expect((await timed.startSceneLoaded)?.path).toBe(START_SCENE);
    });

    test("a game's own text replaces the credit, and its image shrinks to fit the screen", async () => {
        const textOnly = projectWorld();
        await startGame(textOnly, options({splash: shown({...CREDIT, text: "Studio"})}));
        expect([componentsOf(textOnly, UiText).map(text => text.text), componentsOf(textOnly, UiImage)]).toEqual([["Studio"], []]);
        const withImage = projectWorld();
        await startGame(withImage, options({imageDecoders: [BIG_DECODER], splash: shown({...CREDIT, image: BIG_IMAGE_PATH})}));
        expect(steps[0]).toBe(`preload ${BIG_IMAGE_PATH}`);
        expect(componentsOf(withImage, UiText)).toEqual([]);
        const [image] = componentsOf(withImage, UiImage), [size] = componentsOf(withImage, UiSize);
        expect([image.image?.sizeX, image.fit, size.width, size.height]).toEqual([BIG_IMAGE_SIDE_PX, "stretch", FITTED_WIDTH, FITTED_HEIGHT]);
    });

    test("a splash image's sidecar is fetched with it and sets its natural size", async () => {
        const world = projectWorld({[BIG_IMAGE_SIDECAR_PATH]: serializeSpriteImageSidecar({pixelsPerUnit: FINE_PIXELS_PER_UNIT})});
        await startGame(world, options({imageDecoders: [BIG_DECODER], splash: shown({...CREDIT, image: BIG_IMAGE_PATH})}));
        expect(steps[0]).toBe(`preload ${BIG_IMAGE_SIDECAR_PATH},${BIG_IMAGE_PATH}`);
        const [image] = componentsOf(world, UiImage);
        expect([image.image?.widthUnits, image.fit]).toEqual([BIG_IMAGE_SIDE_PX / FINE_PIXELS_PER_UNIT, new UiImage().fit]);
    });

    test("a splash image that does not load fails the start, naming the image", async () => {
        const world = projectWorld();
        const failure = await failureOf(startGame(world, options({splash: shown({...CREDIT, image: "art/missing.png"})})));
        expect(failure.startsWith(`could not load the splash image "art/missing.png": `)).toBe(true);
        expect([splashNames(world), steps.includes("create")]).toEqual([[], false]);
    });
});
