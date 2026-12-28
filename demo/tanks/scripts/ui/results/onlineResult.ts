import {Component} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {boardResultOf, leaderboardsOf} from "@jsengine/engine/leaderboards";
import type {BoardResult, LeaderboardKey} from "@jsengine/engine/leaderboards";
import {NameMenuPhase, NameMenuWatch} from "@jsengine/engine/leaderboards/menu";
import {showUiNode, writeUiText} from "@jsengine/engine/ui";
import {TANKS_CATEGORY} from "../../components";
import {tanksProgressOf} from "../../progress/progress";
import {TanksMenuAction} from "../menu/menuComponents";
import type {TanksMenu} from "../menu/menuPage";

const NO_TEXT = "";
const NO_REVISION = -1;
const SENTENCE_BREAK = ". ";
const LINE_BREAK = ".\n";

export class TanksOnlineResultLine extends Component {
    public static readonly category = TANKS_CATEGORY;
}

function resultOf(world: World): BoardResult {
    return boardResultOf(world, tanksProgressOf(world).runBoard);
}

export class OnlineResult {
    private readonly _nameMenu = new NameMenuWatch();
    private _shownRevision = NO_REVISION;
    private _shownBoard: LeaderboardKey | undefined;

    public constructor(private readonly _menu: TanksMenu) {
    }

    public reset(): void {
        this._shownRevision = NO_REVISION;
        this._shownBoard = undefined;
    }

    public nameMenuTakesInput(world: World): boolean {
        const phase = this._nameMenu.phaseIn(world);
        if (phase === NameMenuPhase.JustClosed && !resultOf(world).needsName) this._menu.focus(TanksMenuAction.Retry);
        return phase !== NameMenuPhase.Closed;
    }

    public follow(world: World): void {
        const revision = leaderboardsOf(world).revision, board = tanksProgressOf(world).runBoard;
        if (!this._menu.isSpawned || (revision === this._shownRevision && board === this._shownBoard)) return;
        this._shownRevision = revision;
        this._shownBoard = board;
        const {lineText, needsName, nameButtonText} = resultOf(world), nameButton = this._menu.buttonOf(TanksMenuAction.EnterName);
        this._menu.write(TanksOnlineResultLine, lineText.replace(SENTENCE_BREAK, LINE_BREAK));
        this._menu.show(TanksOnlineResultLine, lineText !== NO_TEXT);
        writeUiText(world, nameButton, nameButtonText);
        showUiNode(world, nameButton, needsName);
        if (!needsName && this._menu.focusedAction() === TanksMenuAction.EnterName) this._menu.focus(TanksMenuAction.Retry);
    }
}
