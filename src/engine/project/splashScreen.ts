import {BeforeTranslationSystemGroup, NetworkRoles, Resource, rolesOverlap, System} from "../core";
import type {Entity, World} from "../core";
import {Input} from "../input/input";
import type {InputEvent} from "../input/inputEvent";
import type {SceneManager} from "../scene/sceneManager";
import type {ProjectSplash} from "./projectSplash";
import {createSplashScreenEntities, loadSplashScreenContent} from "./splashScreenContent";
import type {SplashScreenContent} from "./splashScreenContent";
import type {GameHost, ShownSplashScreen} from "./startGameTypes";

const NO_EVENTS: readonly InputEvent[] = [];

function noPreload(): Promise<void> {
    return Promise.resolve();
}

function skipsSplash(event: InputEvent): boolean {
    return (event.type === "keyDown" && !event.repeat) || event.type === "pointerDown" || (event.type === "gamepadButton" && event.pressed);
}

export class SplashScreenPlayback extends Resource {
    private elapsedMs = 0;
    private ended = false;

    public constructor(private readonly splash: ProjectSplash, private readonly onEnded: () => void) {
        super();
    }

    public advance(deltaTimeMs: number, events: readonly InputEvent[]): void {
        if (this.ended) return;
        this.elapsedMs += deltaTimeMs;
        const skipped = this.splash.skippable && events.some(skipsSplash);
        if (this.elapsedMs < this.splash.durationMs && !skipped) return;
        this.ended = true;
        this.onEnded();
    }
}

export class SplashScreenSystem extends System {
    public override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected override onCreate(): void {
        this.requireResourceForUpdate(SplashScreenPlayback);
    }

    public onUpdate(): void {
        const events = this.world.resources.tryGet(Input)?.events ?? NO_EVENTS;
        this.world.resources.get(SplashScreenPlayback).advance(this.world.time.deltaTimeMs, events);
    }
}

function removeSplashScreen(world: World, entities: readonly Entity[]): void {
    const entityManager = world.entityManager;
    for (const entity of entities) if (entityManager.exists(entity)) entityManager.destroyEntity(entity);
    world.resources.remove(SplashScreenPlayback);
    world.removeSystem(SplashScreenSystem);
}

export function showSplashScreen(world: World, splash: ProjectSplash, content: SplashScreenContent): ShownSplashScreen {
    const entities = createSplashScreenEntities(world, content);
    const ended = new Promise<void>(resolve => world.resources.insert(new SplashScreenPlayback(splash, resolve)));
    world.getOrCreateSystem(SplashScreenSystem);
    return {ended, remove: () => removeSplashScreen(world, entities)};
}

export async function showProjectSplash(world: World, settings: ProjectSplash, scenes: SceneManager, host: GameHost): Promise<ShownSplashScreen | undefined> {
    if (!rolesOverlap(host.networkRoles ?? NetworkRoles.ClientAndServer, NetworkRoles.Client)) return undefined;
    return showSplashScreen(world, settings, await loadSplashScreenContent(settings, scenes.assets, host.preload ?? noPreload));
}
