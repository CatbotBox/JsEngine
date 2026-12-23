import {App} from "../../../src/engine/core";
import {Key} from "../../../src/engine/input";
import {expect, finishSwarmTest, log} from "../../support/swarm/report";
import {GREEN_SHIFT, RED_SHIFT} from "../../../src/engine/rendering";
import {MemoryPixelPresenter, RGBA_BYTES_PER_PIXEL} from "../../../src/backends/pixels";
import type {PixelFrame, PixelPresenterSize} from "../../../src/backends/pixels";
import {startPixelsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {SwarmConfig} from "../../../demo/swarm/generated/config";
import {SwarmPauseAction} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {projectPlatform, SwarmDriver} from "../../support/swarm/driver";
import {SwarmHostCommandLog} from "../../support/swarm/hostCommandLog";
import {DESKTOP_WINDOW, reportHostWindow} from "../../support/swarm/hostWindow";
import {KEEP_LAST_FRAME, NO_KEYS, ONE_PLAY, SETTLE_FRAMES} from "../../support/swarm/testConstants";
import {swarmerColorOf} from "../../support/swarm/entities";
import {choosePauseAction, openPauseMenu, pauseMenuOpen} from "../../support/swarm/pauseChecks";

const PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};
const HUD_BAND_PX = 16;

function rgbAt(frame: PixelFrame, index: number): number {
    const i = index * RGBA_BYTES_PER_PIXEL;
    return (frame.rgba[i] << RED_SHIFT) | (frame.rgba[i + 1] << GREEN_SHIFT) | frame.rgba[i + 2];
}

function pixelsMatching(frame: PixelFrame, firstRow: number, lastRow: number, matches: (rgb: number) => boolean): number {
    let count = 0;
    for (let index = firstRow * frame.widthPx; index < lastRow * frame.widthPx; index++) if (matches(rgbAt(frame, index))) count++;
    return count;
}

async function runOnPixels(): Promise<void> {
    log("--- Swarm on pixels");
    const presenter = new MemoryPixelPresenter(PIXEL_SIZE);
    const platform = projectPlatform();
    const world = new App({platform}).createDebugWorld();
    await startPixelsDemo(world, presenter, SWARM_PROJECT);
    const audio = new SwarmHostCommandLog();
    audio.install(world);
    reportHostWindow(world, DESKTOP_WINDOW);
    const driver = new SwarmDriver(world, () => {
        presenter.frames.splice(0, presenter.frames.length - KEEP_LAST_FRAME);
        audio.drain();
    });
    const skyRgb = world.resources.get(SwarmConfig).backdrop.sky.sectors[0].pixelsColor;
    const isPainted = (rgb: number) => rgb !== skyRgb;
    const swarmerRgb = swarmerColorOf(world);
    const isSwarmer = (rgb: number) => rgb === swarmerRgb;

    driver.step(SETTLE_FRAMES);
    const title = presenter.lastFrame!;
    expect(title.widthPx === PIXEL_SIZE.widthPx && title.heightPx === PIXEL_SIZE.heightPx, "the pixel frame has the presenter's size");
    expect(pixelsMatching(title, 0, title.heightPx, isPainted) > 0, "the title screen paints pixels");

    driver.tap(Key.Enter);
    driver.step();
    await pendingWorkSettled();
    const swarmersVisible = driver.runUntil(() => pixelsMatching(presenter.lastFrame!, 0, PIXEL_SIZE.heightPx, isSwarmer) > 0, () => driver.hold(NO_KEYS));
    const playing = presenter.lastFrame!;
    expect(swarmersVisible, `swarmers are drawn in their colour (${pixelsMatching(playing, 0, playing.heightPx, isSwarmer)} px)`);
    expect(pixelsMatching(playing, 0, HUD_BAND_PX, isPainted) > 0, "the HUD text paints the top band");
    expect(pixelsMatching(playing, HUD_BAND_PX, playing.heightPx, isPainted) > 0, "the playfield paints non-background pixels");
    const musicPlays = audio.playsOf("musicGameplay.wav");
    expect(musicPlays.length === ONE_PLAY && musicPlays[0].loop, "the gameplay music plays, looping, on pixels too");

    openPauseMenu(driver);
    expect(platform.quitCount === 0 && pauseMenuOpen(world), "Esc opens the pause menu on pixels too");
    choosePauseAction(world, driver, SwarmPauseAction.QuitGame);
    driver.step();
    expect(platform.quitCount === 1, "QUIT GAME in the pause menu quits on pixels");
}

async function main(): Promise<void> {
    await runOnPixels();
    finishSwarmTest("swarm pixels");
}

void main();
