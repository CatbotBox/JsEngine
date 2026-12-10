import {BeforeTranslationSystemGroup, commandBufferOf, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {GhostOwner, localGhostOwnerOf, NO_GHOST_OWNER} from "@jsengine/engine/network";
import {TextColor} from "@jsengine/engine/rendering";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {TanksConfig} from "../../generated/config";
import type {FreeForAllHudConfig} from "../../generated/config";
import {FIRST_BOT_STYLE, Tank} from "../components";
import {isVersus, TANKS_CONFIG_FILE} from "../session";
import {ScoreSlot, TanksHud} from "../hud/hudComponents";
import {HudSystem} from "../hud/hudSystem";
import {showUiText, TextMemo} from "../hud/uiTexts";
import {destroyMenuEntities} from "../ui/menu/spawnedMenus";
import {NO_SLOT, VersusFeedLine, VersusKill, VersusMatch, VersusStanding} from "./versusComponents";
import {participantTintOf, shortNameOf, StandingRecords} from "./versusRanking";
import type {Participant} from "./versusRanking";
import {FIRST_ROUND} from "./versusState";

const KILL_FEED_PREFAB_FIELD = "TanksConfig.freeForAll.killFeedPrefab";
const NO_TEXT = "";
const NO_KILLS = 0;
const NO_SCORE = -1;
const FIRST_ROUND_NUMBER = 1;
const FIRST_SLOT = 1;
const NO_FLAGS = 0;
const NO_ENTITIES: readonly Entity[] = [];
const LOCAL_FLAG = 1;
const LEADER_FLAG = 2;
const BOT_FLAG = 4;
const STYLE_KEY_STRIDE = 8;
const TANK_ROWS = {read: {tank: Tank}};
const SLOT_ROWS = {read: {slot: ScoreSlot}, write: {label: UiText}};
const KILL_ROWS = {read: {kill: VersusKill}};
const LINE_ROWS = {read: {line: VersusFeedLine}, write: {label: UiText}};

class FeedParticipant implements Participant {
    public slot = NO_SLOT;
    public bot = false;
    public botStyle = FIRST_BOT_STYLE;
}

class FeedEntry {
    public serial = 0;
    public readonly killer = new FeedParticipant();
    public readonly victim = new FeedParticipant();
}

function bySerialNewestFirst(a: FeedEntry, b: FeedEntry): number {
    return b.serial - a.serial;
}

export class VersusHudSystem extends System {
    private _huds = this.createEntityQuery([TanksHud]);
    private _slots = this.createEntityQuery([ScoreSlot, UiText]);
    private _standings = this.createEntityQuery([VersusStanding]);
    private _tanks = this.createEntityQuery([Tank, GhostOwner]);
    private _matches = this.createEntityQuery([VersusMatch]);
    private _kills = this.createEntityQuery([VersusKill]);
    private _feedLines = this.createEntityQuery([VersusFeedLine, UiText]);
    private readonly _records = new StandingRecords();
    private readonly _roundKills: number[] = [];
    private readonly _scoreTexts: TextMemo[] = [];
    private readonly _goalText = new TextMemo();
    private readonly _feedPool: FeedEntry[] = [];
    private readonly _feed: FeedEntry[] = [];
    private readonly _lineTexts: TextMemo[] = [];
    private _feedEntities: readonly Entity[] = NO_ENTITIES;
    private _feedHud: Entity = NULL_ENTITY;
    private _config!: TanksConfig;
    private _localOwner = NO_GHOST_OWNER;
    private _leaderKills = NO_KILLS;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [HudSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksConfig);
        this.requireAnyForUpdate(this._huds);
    }

    onUpdate(): void {
        const hud = this._huds.tryGetSingleton({hud: TanksHud}, INCLUDING_DISABLED)?.hud;
        if (hud === undefined || !isVersus(this.world)) {
            this.closeFeed();
            return;
        }
        this._config = this.world.resources.get(TanksConfig);
        this._localOwner = localGhostOwnerOf(this.world);
        this._records.gather(this._standings);
        this.gatherRoundKills();
        this._slots.stream(SLOT_ROWS).consume(({slot, label}) => this.showScore(slot.player, label));
        showUiText(this.world, hud.botScore, NO_TEXT, this._config.botTint);
        this.showGoal(hud);
        this.showFeed(hud.hud);
    }

    private gatherRoundKills(): void {
        const kills = this._roundKills;
        kills.length = this._config.maxPlayers + FIRST_SLOT;
        kills.fill(NO_KILLS);
        this._leaderKills = NO_KILLS;
        this._tanks.stream(TANK_ROWS).consume(({tank}) => {
            if (tank.team < FIRST_SLOT || tank.team >= kills.length) return;
            kills[tank.team] = tank.kills;
            this._leaderKills = Math.max(this._leaderKills, tank.kills);
        });
    }

    private showScore(slot: number, label: UiText): typeof Unchanged | undefined {
        const standing = this._records.ofSlot(slot), memo = this.memoOf(this._scoreTexts, slot);
        const kills = standing === undefined ? NO_SCORE : this._roundKills[slot] ?? NO_KILLS;
        const local = standing !== undefined && !standing.bot && standing.ownerId === this._localOwner;
        const leader = kills > NO_KILLS && kills === this._leaderKills;
        const flags = (local ? LOCAL_FLAG : NO_FLAGS) + (leader ? LEADER_FLAG : NO_FLAGS) + (standing?.bot === true ? BOT_FLAG : NO_FLAGS) + (standing?.botStyle ?? FIRST_BOT_STYLE) * STYLE_KEY_STRIDE;
        if (memo.isStale(kills, flags)) memo.remember(kills, standing === undefined ? NO_TEXT : this.scoreText(standing, kills, local, leader), flags);
        const text = memo.text, foreground = TextColor.packedRgb(standing === undefined ? this._config.botTint : participantTintOf(this._config, standing));
        if (label.text === text && label.foreground === foreground) return Unchanged;
        label.text = text;
        label.foreground = foreground;
        return undefined;
    }

    private scoreText(participant: Participant, kills: number, local: boolean, leader: boolean): string {
        const hud = this._config.freeForAll.hud, name = shortNameOf(hud, participant);
        const format = leader ? (local ? hud.localLeaderFormat : hud.leaderFormat) : (local ? hud.localScoreFormat : hud.scoreFormat);
        return formatHudText(format, {name, kills});
    }

    private showGoal(hud: Readonly<TanksHud>): void {
        const freeForAll = this._config.freeForAll, round = this._matches.tryGetSingleton({match: VersusMatch})?.match.round ?? FIRST_ROUND;
        if (this._goalText.isStale(round, freeForAll.killsToWin)) {
            this._goalText.remember(round, formatHudText(freeForAll.hud.goalFormat, {round: round + FIRST_ROUND_NUMBER, rounds: freeForAll.rounds, kills: freeForAll.killsToWin}), freeForAll.killsToWin);
        }
        showUiText(this.world, hud.goal, this._goalText.text, this._config.hud.dimTextRgb);
    }

    private showFeed(hudRoot: Entity): void {
        if (hudRoot !== this._feedHud) this.openFeed(hudRoot);
        this.gatherFeed();
        const hud = this._config.freeForAll.hud;
        this._feedLines.stream(LINE_ROWS).consume(({line, label}) => this.showFeedLine(hud, line.line, label));
    }

    private openFeed(hudRoot: Entity): void {
        this.closeFeed();
        if (hudRoot === NULL_ENTITY) return;
        const prefab = requirePrefab(this._config.freeForAll.killFeedPrefab, KILL_FEED_PREFAB_FIELD, TANKS_CONFIG_FILE), buffer = commandBufferOf(this.world);
        const spawned = this.world.resources.get(PrefabSpawner).spawn(buffer, prefab);
        buffer.addComponent(spawned.root, new Parent(hudRoot));
        this._feedEntities = spawned.entities;
        this._feedHud = hudRoot;
        for (const memo of this._lineTexts) memo.forget();
    }

    private closeFeed(): void {
        if (this._feedHud === NULL_ENTITY) return;
        destroyMenuEntities(this.world, this._feedEntities);
        this._feedEntities = NO_ENTITIES;
        this._feedHud = NULL_ENTITY;
    }

    private gatherFeed(): void {
        const feed = this._feed, pool = this._feedPool;
        feed.length = 0;
        this._kills.stream(KILL_ROWS).consume(({kill}) => {
            if (pool.length <= feed.length) pool.push(new FeedEntry());
            const entry = pool[feed.length];
            entry.serial = kill.serial;
            this.describe(entry.killer, kill.killer, kill.killerBot);
            this.describe(entry.victim, kill.victim, kill.victimBot);
            feed.push(entry);
        });
        feed.sort(bySerialNewestFirst);
    }

    private describe(participant: FeedParticipant, slot: number, bot: boolean): void {
        const standing = this._records.ofSlot(slot);
        participant.slot = slot;
        participant.bot = bot;
        participant.botStyle = standing !== undefined && standing.bot === bot ? standing.botStyle : FIRST_BOT_STYLE;
    }

    private showFeedLine(hud: FreeForAllHudConfig, line: number, label: UiText): typeof Unchanged | undefined {
        const entry = this._feed[line], memo = this.memoOf(this._lineTexts, line);
        const serial = entry?.serial ?? NO_SCORE;
        if (memo.isStale(serial)) {
            memo.remember(serial, entry === undefined ? NO_TEXT : formatHudText(hud.killFeedFormat, {killer: shortNameOf(hud, entry.killer), victim: shortNameOf(hud, entry.victim)}));
        }
        const text = memo.text, foreground = TextColor.packedRgb(entry === undefined ? this._config.hud.textRgb : participantTintOf(this._config, entry.killer));
        if (label.text === text && label.foreground === foreground) return Unchanged;
        label.text = text;
        label.foreground = foreground;
        return undefined;
    }

    private memoOf(memos: TextMemo[], index: number): TextMemo {
        while (memos.length <= index) memos.push(new TextMemo());
        return memos[index];
    }
}
