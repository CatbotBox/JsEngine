import {Key} from "../../../src/engine/input";
import {MarblePhase} from "../../../demo/marble/generated/resources";
import {MarbleMenuAction, TitlePage} from "../../../demo/marble/scripts/menuComponents";
import {playFirstRoll} from "../../support/marble/levelRoutes";
import {expect, finishMarbleTest, log} from "../../support/marble/report";
import {progressStore, startCellsMarble} from "../../support/marble/session";
import type {MarbleSession} from "../../support/marble/session";

const FIRST_LEVEL = 0;
const LANES_LEVEL = 1;
const ONE_PLAY = 1;
const NO_PLAYS = 0;
const NO_QUITS = 0;
const MOVE_FILE = "menuMove.wav";
const CONFIRM_FILE = "menuConfirm.wav";
const BACK_FILE = "menuBack.wav";
const DENIED_FILE = "menuDenied.wav";
const ROLL_FILE = "roll.wav";
const MENU_FILES: readonly string[] = [MOVE_FILE, CONFIRM_FILE, BACK_FILE, DENIED_FILE];
const MAX_VOLUME_STEPS = 12;

class MenuSoundCounter {
    private readonly before = new Map<string, number>();

    public constructor(private readonly session: MarbleSession) {
        this.mark();
    }

    public mark(): void {
        for (const file of MENU_FILES) this.before.set(file, this.session.hostCommands.playsOf(file).length);
    }

    public since(file: string): number {
        return this.session.hostCommands.playsOf(file).length - (this.before.get(file) ?? NO_PLAYS);
    }

    public onlyPlayed(file: string, label: string): void {
        const others = MENU_FILES.filter(other => other !== file && this.since(other) !== NO_PLAYS);
        expect(this.since(file) === ONE_PLAY && others.length === NO_PLAYS, `${label} plays ${file} once (${this.since(file)}${others.length === NO_PLAYS ? "" : `, also ${others.join(", ")}`})`);
        this.mark();
    }
}

async function checkTitleAndSettings(session: MarbleSession, sounds: MenuSoundCounter): Promise<void> {
    log("--- title and settings");
    const driver = session.driver;
    expect(await driver.titleLoaded(), "the title loads");
    sounds.mark();
    driver.press(Key.Down);
    sounds.onlyPlayed(MOVE_FILE, "Down on the front page");
    driver.press(Key.Up);
    sounds.onlyPlayed(MOVE_FILE, "Up on the front page");
    driver.press(Key.Down);
    sounds.mark();
    driver.press(Key.Enter);
    sounds.onlyPlayed(CONFIRM_FILE, "opening the Levels page");
    driver.click(driver.button(MarbleMenuAction.StartLevel, LANES_LEVEL));
    sounds.onlyPlayed(DENIED_FILE, "clicking a locked level");
    expect(driver.state.phase === MarblePhase.Title, "the locked level does not start");
    driver.press(Key.Escape);
    sounds.onlyPlayed(BACK_FILE, "Esc out of the Levels page");
    expect(driver.titlePage() === TitlePage.Front && session.platform.quitCount === NO_QUITS, "Esc on the Levels page goes back to the front page");
    driver.press(Key.Down);
    sounds.mark();
    driver.press(Key.Enter);
    sounds.onlyPlayed(DENIED_FILE, "Enter on the locked Marathon");

    while (driver.focusedButton()?.action !== MarbleMenuAction.OpenSettings) driver.press(Key.Down);
    sounds.mark();
    driver.press(Key.Enter);
    driver.settleMenu();
    sounds.onlyPlayed(CONFIRM_FILE, "opening the settings");
    driver.press(Key.Right);
    sounds.onlyPlayed(MOVE_FILE, "raising the music volume");
    for (let step = 0; step < MAX_VOLUME_STEPS; step++) driver.press(Key.Right);
    sounds.mark();
    driver.press(Key.Right);
    sounds.onlyPlayed(DENIED_FILE, "pushing the music volume past its limit");
    driver.press(Key.Down);
    sounds.onlyPlayed(MOVE_FILE, "Down in the settings");
    driver.press(Key.Escape);
    driver.settleMenu();
    sounds.onlyPlayed(BACK_FILE, "Esc out of the settings");
}

async function checkPause(session: MarbleSession, sounds: MenuSoundCounter): Promise<void> {
    log("--- pause");
    const driver = session.driver;
    expect(await driver.startLevelFromTitle(FIRST_LEVEL), "the first level starts");
    const roll = session.hostCommands.latestPlayOf(ROLL_FILE);
    const menuPlays = MENU_FILES.flatMap(file => session.hostCommands.playsOf(file));
    expect(roll !== undefined && menuPlays.length > NO_PLAYS && menuPlays.every(play => play.bus === roll.bus), `menu sounds play on the effects bus (bus ${roll?.bus})`);
    sounds.mark();
    driver.press(Key.Escape);
    driver.settleMenu();
    sounds.onlyPlayed(CONFIRM_FILE, "opening the pause menu");
    driver.press(Key.Down);
    sounds.onlyPlayed(MOVE_FILE, "Down in the pause menu");
    driver.press(Key.Escape);
    sounds.onlyPlayed(BACK_FILE, "Esc out of the pause menu");
    expect(!driver.state.paused, "Esc resumes");
}

function checkResults(session: MarbleSession, sounds: MenuSoundCounter): void {
    log("--- results");
    const driver = session.driver;
    expect(playFirstRoll(driver) && driver.won, "the first level is won");
    driver.release();
    driver.awaitResults();
    sounds.mark();
    driver.press(Key.Down);
    sounds.onlyPlayed(MOVE_FILE, "Down on the results");
    driver.press(Key.Up);
    sounds.mark();
    driver.press(Key.Enter);
    sounds.onlyPlayed(CONFIRM_FILE, "Next level on the results");
    expect(driver.state.phase === MarblePhase.Loading, "Next level loads the lanes");
}

async function main(): Promise<void> {
    const session = await startCellsMarble(progressStore([], []));
    const sounds = new MenuSoundCounter(session);
    await checkTitleAndSettings(session, sounds);
    await checkPause(session, sounds);
    checkResults(session, sounds);
    finishMarbleTest("marble menu sounds");
}

void main();
