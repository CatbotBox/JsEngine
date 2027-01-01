import {App, commandBufferOf, EntityQuery} from "../../../src/engine/core";
import type {DebugWorld, World} from "../../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../../src/engine/input";
import {
    GhostOwner,
    InterpolatedGhost,
    NetworkClient,
    NetworkClientState,
    NetworkCloseReason,
    NetworkServer,
    NetworkSettings,
    NetworkStats,
    formatNetworkStats,
    NO_GHOST_OWNER,
    PredictedGhost,
} from "../../../src/engine/network";
import {PrefabSpawner, SceneLoader} from "../../../src/engine/scene";
import type {PrefabAsset} from "../../../src/engine/scene";
import {particlesOf} from "../../../src/engine/particles";
import {LocalPosition} from "../../../src/engine/translation";
import {MemoryNetwork} from "../../../src/engine/testing/memoryNetwork";
import type {MemoryNetworkConditions} from "../../../src/engine/testing/memoryNetwork";
import {MemoryTerminal} from "../../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../../src/hosts/terminal";
import {TerminalScreen} from "../../support/terminalScreen";
import {startCellsDemo, SWARM_PROJECT} from "../../support/demoProjects";
import {pendingWorkSettled} from "../../support/demoFrameHashScripts";
import {Boss, BossPhase, ExplosionChain} from "../../../demo/swarm/scripts/bosses/bossComponents";
import {Enemy, EnemyShot} from "../../../demo/swarm/scripts/enemies/enemyComponents";
import {Spitter} from "../../../demo/swarm/scripts/enemies/enemyKindComponents";
import {AimMarker, NETWORK_POSITION_STEP_UNITS, Ship, ShipCommand} from "../../../demo/swarm/scripts/player/shipComponents";
import {SwarmPauseAction, SwarmPauseButton, SwarmPauseMenu} from "../../../demo/swarm/scripts/ui/pause/pauseComponents";
import {SwarmGameOverAction, SwarmGameOverButton} from "../../../demo/swarm/scripts/ui/gameOver/gameOverComponents";
import {enabledMenuButtonOf} from "../../../src/engine/ui/gameMenu";
import {BossKind, SwarmConfig, SwarmPhase, SwarmRunOptions, SwarmState} from "../../../demo/swarm/generated/resources";
import {seededSwarmPlatform, startSwarmServerWorld} from "../../support/swarm/coopWorlds";
import {checkDasherHitTints} from "../../support/swarm/dasherChecks";
import {unlockEverySwarmOption} from "../../support/swarm/progress";
import {SwarmAugmentChoice} from "../../../demo/swarm/scripts/ui/hud/hudPanelComponents";
import {centerOf, pressPointer, releasePointer} from "../../support/uiPointer";
import {fullLogoRow} from "../../support/swarm/screens";
import {expect, finishTest, log, NETWORK_WARNINGS, recordConsole} from "../../support/integrationReport";
import {SaveData} from "../../../src/engine/saveData";
import {HIGH_SCORES_DOCUMENT, STATS_DOCUMENT} from "../../../demo/swarm/scripts/progress/saveDocuments";
import {highScoreTable, HighScoreMode} from "../../../demo/swarm/scripts/progress/highScores";
import {offerAugments} from "../../../demo/swarm/scripts/augments/augmentOffers";
import {picksOf} from "../../../demo/swarm/scripts/augments/augmentPicks";
import {shipLoadoutOf} from "../../../demo/swarm/scripts/augments/shipLoadouts";
import {augmentPicksAfterWave} from "../../../demo/swarm/scripts/augments/augmentSchedule";
import {showsBossBar as worldShowsBossBar} from "../../support/swarm/hudNodes";
import {TITLE_SCENE_FILE} from "../../../demo/swarm/scripts/flow/runTransitions";
import {fullExtentOf, SwarmArena} from "../../../demo/swarm/scripts/arena/arena";
import {bossHitPointsAt} from "../../../demo/swarm/scripts/bosses/bossWaves";
import {maxEnemiesAliveOf} from "../../../demo/swarm/scripts/bosses/bossActions";
import {difficultyOf, scaledHitPoints} from "../../../demo/swarm/scripts/flow/runOptions";
import {extraPlayerScale} from "../../../demo/swarm/scripts/waves/teamScaling";
import {rampStepsAt, waveCurveValueAt} from "../../../demo/swarm/scripts/waves/waveCurves";
import type {Color} from "../../../src/engine/rendering";
import {Sprite} from "../../../src/engine/rendering/2d";
import type {SpriteImage} from "../../../src/engine/rendering/2d";
import {UiFocus, UiInteractable} from "../../../src/engine/ui";

const NETWORK_SEED = 20261201;
const TICKS_PER_SECOND = 60;
const TICK_MS = 1000 / TICKS_PER_SECOND;
const TERMINAL_SIZE = {columns: 180, rows: 50};
const CONDITIONS: MemoryNetworkConditions = {oneWayLatencyMs: 40, jitterMs: 8, lossFraction: 0, retransmitDelayMs: 0};
const MAX_JOIN_TICKS = 3 * TICKS_PER_SECOND;
const MAX_WAIT_TICKS = 60 * TICKS_PER_SECOND;
const SETTLE_TICKS = TICKS_PER_SECOND;
const MOVE_TICKS = 30;
const FIRST_PLAYER = 1;
const SECOND_PLAYER = 2;
const ONE_SHIP = 1;
const TWO_SHIPS = 2;
const TWO_PLAYERS = 2;
const FIRST_CYCLE = 0;
const LAST_LIFE = 1;
const SAFE_LIVES = 99;
const FIRST_CHOICE = 0;
const SECOND_CHOICE = 1;
const NO_PRESSES = 0;
const ONE_PICK = 1;
const NO_MAGAZINE = 0;
const NO_COMBO = 0;
const HELD_INTERMISSION_MS = 600000;
const FAR_SHOT_X_UNITS = -35;
const FAR_SHOT_Y_UNITS = -20;
const OCTANTS = 8;
const OCTANT_RAD = Math.PI / 4;
const ALIGN_TOLERANCE_UNITS = 1;
const NO_KEYS: readonly Key[] = [];
const FIRE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.Right], [Key.Right, Key.Down], [Key.Down], [Key.Left, Key.Down],
    [Key.Left], [Key.Left, Key.Up], [Key.Up], [Key.Right, Key.Up],
];
const MOVE_KEYS_BY_OCTANT: readonly (readonly Key[])[] = [
    [Key.D], [Key.D, Key.S], [Key.S], [Key.A, Key.S],
    [Key.A], [Key.A, Key.W], [Key.W], [Key.D, Key.W],
];
const LINE_BREAK = "\n";
const HUD_STATUS_MARK = "SCORE ";
const NO_STATUS_LINE = "";
const GAMEPLAY_SCENE = "scenes/main.scene.json";
const NETWORK_STATS_PREFIX = "RTT ";
const ONE_BOMB = 1;
const ONE_WAVE = 1;
const BOMB_TEST_OFFSET_UNITS = 8;
const BAR_NAME_PREFIX = "] ";
const BULWARK_MODEL = 1;
const STRIKER_MODEL = 2;
const EASY_DIFFICULTY = 2;
const EASY_SCORE = 987654;
const ONE_TICK = 1;
const PAUSED_TICKS = 30;
const SPEED_RATIO_TOLERANCE = 0.03;
const UNIT_DECIMALS = 2;
const ONE_REROLL = 1;
const NO_REROLLS = 0;
const NO_REROLLS_TEXT = "no rerolls left";
const FIRST_LOGO_ROW = 0;
const PAUSE_BUTTON_COUNT = Object.keys(SwarmPauseAction).length;
const ONE_ENTRY = 1;
const NEW_HIGH_SCORE = "NEW HIGH SCORE";
const CLIENT_TUNED_LIVES = 2;
const CUSTOM_TEXT = "CUSTOM";
const ONE_MARKER = 1;
const SHOWN_MARKER_OPACITY = 1;
const HIDDEN_MARKER_OPACITY = 0;
const AIM_TICKS = 4;
const MARKER_TOLERANCE_UNITS = 0.01;

recordConsole({forbiddenWarnings: NETWORK_WARNINGS});

function octantOf(dx: number, dy: number): number {
    return ((Math.round(Math.atan2(dy, dx) / OCTANT_RAD) % OCTANTS) + OCTANTS) % OCTANTS;
}

interface ShipView {
    readonly owner: number;
    readonly x: number;
    readonly y: number;
    readonly hitsTaken: number;
    readonly model: number;
    readonly image: SpriteImage | undefined;
    readonly predicted: boolean;
    readonly interpolated: boolean;
    readonly name: string | undefined;
}

function shipsIn(world: World): ShipView[] {
    const ships: ShipView[] = [];
    const query = new EntityQuery(world, [Ship, GhostOwner, LocalPosition]);
    query.stream({read: {ship: Ship, owner: GhostOwner, position: LocalPosition}, optional: {sprite: Sprite, predicted: PredictedGhost, interpolated: InterpolatedGhost}}, {includeEntity: true})
        .forEach(({entity, ship, owner, position, sprite, predicted, interpolated}) => ships.push({
            owner: owner.connectionId,
            x: position.x,
            y: position.y,
            hitsTaken: ship.hitsTaken,
            model: ship.model,
            image: sprite?.image as SpriteImage | undefined,
            predicted: predicted !== undefined,
            interpolated: interpolated !== undefined,
            name: world.entityManager.nameOf(entity),
        }));
    query.dispose();
    return ships.sort((a, b) => a.owner - b.owner);
}

interface AimMarkerView {
    readonly owner: number;
    readonly x: number;
    readonly y: number;
    readonly opacity: number;
}

function aimMarkersIn(world: World): AimMarkerView[] {
    const markers: AimMarkerView[] = [];
    const query = new EntityQuery(world, [AimMarker, Sprite, LocalPosition]);
    query.stream({read: {marker: AimMarker, sprite: Sprite, position: LocalPosition}}).forEach(({marker, sprite, position}) => markers.push({
        owner: world.entityManager.getComponent<GhostOwner>(marker.ship, GhostOwner)?.connectionId ?? NO_GHOST_OWNER,
        x: position.x,
        y: position.y,
        opacity: sprite.opacity,
    }));
    query.dispose();
    return markers;
}

function describeAimMarkers(world: World): string {
    return aimMarkersIn(world).map(marker => `ship ${marker.owner} at ${marker.x.toFixed(UNIT_DECIMALS)},${marker.y.toFixed(UNIT_DECIMALS)} opacity ${marker.opacity}`).join("; ") || "none";
}

function aimsRightWithOwnMarker(client: CoopClient, distanceUnits: number): boolean {
    const markers = aimMarkersIn(client.world), ship = client.ownShip();
    return markers.length === ONE_MARKER && ship !== undefined && markers[0].owner === client.owner && markers[0].opacity === SHOWN_MARKER_OPACITY
        && Math.abs(markers[0].x - (ship.x + distanceUnits)) < MARKER_TOLERANCE_UNITS && Math.abs(markers[0].y - ship.y) < MARKER_TOLERANCE_UNITS;
}

function hidesOwnMarker(client: CoopClient): boolean {
    const markers = aimMarkersIn(client.world);
    return markers.length === ONE_MARKER && markers[0].owner === client.owner && markers[0].opacity === HIDDEN_MARKER_OPACITY;
}

async function checkCoopAimMarkers(session: CoopSession, first: CoopClient, second: CoopClient, config: SwarmConfig): Promise<void> {
    first.hold([Key.Right]);
    await session.run(AIM_TICKS);
    const shown = await session.runUntil(() => aimsRightWithOwnMarker(first, config.ship.aimMarker.distanceUnits));
    expect(shown && hidesOwnMarker(second) && aimMarkersIn(session.server.world).length === 0,
        `each player draws one aim marker, for its own ship only: the first player's aims where it fires and the second's stays hidden; the server draws none `
        + `(first: ${describeAimMarkers(first.world)}; second: ${describeAimMarkers(second.world)})`);
    first.hold(NO_KEYS);
    await session.run(SETTLE_TICKS);
}

function enemyPositionsKey(world: World): string {
    return liveEnemiesIn(world).map(enemy => `${enemy.x},${enemy.y}`).sort().join(";");
}

function sameChoices(a: readonly number[], b: readonly number[]): boolean {
    return a.length === b.length && a.every((value, index) => value === b[index]);
}

function pauseMenuOpenIn(world: World): boolean {
    const query = new EntityQuery(world, [SwarmPauseMenu]);
    const open = query.hasEntity();
    query.dispose();
    return open;
}

function focusedPauseActionIn(world: World): SwarmPauseAction | undefined {
    const focused = world.resources.getOrCreate(UiFocus).focused;
    if (!world.entityManager.exists(focused)) return undefined;
    return world.entityManager.getComponent<SwarmPauseButton>(focused, SwarmPauseButton)?.action;
}

function focusedGameOverActionIn(world: World): SwarmGameOverAction | undefined {
    return enabledMenuButtonOf(world, world.resources.getOrCreate(UiFocus).focused, SwarmGameOverButton)?.action;
}

function restartDisabledIn(world: World): boolean {
    let disabled = false;
    const query = new EntityQuery(world, [SwarmPauseButton, UiInteractable]);
    query.stream({read: {button: SwarmPauseButton, interactable: UiInteractable}}).forEach(({button, interactable}) => {
        if (button.action === SwarmPauseAction.Restart && interactable.disabled) disabled = true;
    });
    query.dispose();
    return disabled;
}

function shipOf(world: World, owner: number): ShipView | undefined {
    return shipsIn(world).find(ship => ship.owner === owner);
}

interface EnemyView {
    readonly x: number;
    readonly y: number;
}

function liveEnemiesIn(world: World): EnemyView[] {
    const enemies: EnemyView[] = [];
    const query = new EntityQuery(world, [Enemy, LocalPosition]);
    query.stream({read: {enemy: Enemy, position: LocalPosition}}).forEach(({enemy, position}) => {
        if (enemy.hitPoints > 0) enemies.push({x: position.x, y: position.y});
    });
    query.dispose();
    return enemies;
}

function clearServerWave(world: World, state: SwarmState): void {
    const enemies = new EntityQuery(world, [Enemy]);
    const buffer = commandBufferOf(world);
    enemies.stream({read: {enemy: Enemy}}, {includeEntity: true}).forEach(({entity}) => buffer.destroyEntity(entity));
    enemies.dispose();
    state.waveEnemiesSpawned = state.waveEnemyTarget;
}

function enemyShotsIn(world: World): number {
    const query = new EntityQuery(world, [EnemyShot]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

function everyShipVulnerable(world: World): boolean {
    let vulnerable = true;
    const query = new EntityQuery(world, [Ship]);
    query.stream({read: {ship: Ship}}).forEach(({ship}) => {
        if (ship.invulnerableRemainingMs > 0) vulnerable = false;
    });
    query.dispose();
    return vulnerable;
}

function enemyShotPrefabOf(world: World): PrefabAsset {
    const spawner = world.resources.get(PrefabSpawner);
    for (const enemy of world.resources.get(SwarmConfig).waves.enemies) {
        if (enemy.prefab === undefined) continue;
        const projectile = spawner.templateOf(enemy.prefab).rootComponentDefaults(Spitter)?.projectile;
        if (projectile !== undefined) return projectile;
    }
    throw new Error("SwarmConfig lists no spitter with a projectile");
}

function spawnOnServer(world: World, prefab: PrefabAsset, x: number, y: number): void {
    const position = world.resources.get(PrefabSpawner).spawn(commandBufferOf(world), prefab).rootComponent(LocalPosition);
    position.x = x;
    position.y = y;
}

function shipMagazinesIn(world: World): number[] {
    const magazines: number[] = [];
    const query = new EntityQuery(world, [Ship]);
    query.stream({read: {ship: Ship}}).forEach(({ship}) => magazines.push(ship.magazineShots));
    query.dispose();
    return magazines;
}

function shockwavesIn(world: World): number {
    return world.resources.get(SwarmConfig).bomb.shockwaves.reduce((count, {effect}) => count + particlesOf(world).aliveCount(effect), 0);
}

function explosionChainsIn(world: World): number {
    const query = new EntityQuery(world, [ExplosionChain]);
    const count = query.enabledEntityCount();
    query.dispose();
    return count;
}

interface BossView {
    readonly kind: BossKind;
    readonly phase: BossPhase;
    readonly hitPoints: number;
    readonly maxHitPoints: number;
    readonly woundedTint: Color;
}

function liveBossesIn(world: World): BossView[] {
    const bosses: BossView[] = [];
    const query = new EntityQuery(world, [Boss, Enemy]);
    query.stream({read: {boss: Boss, enemy: Enemy}}).forEach(({boss, enemy}) => {
        if (enemy.hitPoints > 0) bosses.push({kind: boss.kind, phase: boss.phase, hitPoints: enemy.hitPoints, maxHitPoints: boss.maxHitPoints, woundedTint: enemy.woundedTint});
    });
    query.dispose();
    return bosses;
}

function setServerBossHitPoints(world: World, hitPoints: number): void {
    const query = new EntityQuery(world, [Boss, Enemy]);
    query.stream({write: {enemy: Enemy}}).forEach(({enemy}) => {
        enemy.hitPoints = hitPoints;
    });
    query.dispose();
}

function moveServerBoss(world: World, x: number, y: number): void {
    const query = new EntityQuery(world, [Boss, LocalPosition]);
    query.stream({write: {position: LocalPosition}}).forEach(({position}) => {
        position.x = x;
        position.y = y;
    });
    query.dispose();
}

function showsBossBar(client: CoopClient, config: SwarmConfig, boss: BossView): boolean {
    const name = config.bosses.hiveQueen.stats.name;
    return client.screen.text().includes(name) && worldShowsBossBar(client.world, name, boss.hitPoints, boss.maxHitPoints);
}

function seesServerBoss(client: CoopClient, config: SwarmConfig, serverBoss: BossView | undefined): boolean {
    const clientBoss = liveBossesIn(client.world)[0];
    return serverBoss !== undefined && clientBoss !== undefined && clientBoss.kind === serverBoss.kind && clientBoss.phase === serverBoss.phase
        && clientBoss.hitPoints === serverBoss.hitPoints && clientBoss.maxHitPoints === serverBoss.maxHitPoints && showsBossBar(client, config, serverBoss);
}

function checkTwoPlayerWave(server: CoopServer, config: SwarmConfig): void {
    const scaling = config.coop.playerScaling, waves = config.waves, state = server.state;
    const onePlayerCount = waveCurveValueAt(waves.enemyCount, rampStepsAt(waves, state.wave)) * difficultyOf(server.world).enemyCountMultiplier;
    const expectedCount = Math.round(onePlayerCount * extraPlayerScale(scaling.enemyCountPerExtraPlayer, TWO_PLAYERS));
    const expectedCap = Math.round(config.bosses.maxEnemiesAlive * extraPlayerScale(scaling.escortCapPerExtraPlayer, TWO_PLAYERS));
    expect(state.wavePlayers === TWO_PLAYERS && state.waveEnemyTarget === expectedCount && maxEnemiesAliveOf(server.world) === expectedCap,
        `with two players wave ${state.wave} sends ${state.waveEnemyTarget} enemies (expected ${expectedCount}, one player ${Math.round(onePlayerCount)}) and lets ${maxEnemiesAliveOf(server.world)} live during boss fights (expected ${expectedCap})`);
}

async function checkCoopBoss(session: CoopSession, config: SwarmConfig, bomber: CoopClient): Promise<void> {
    const server = session.server, stats = config.bosses.hiveQueen.stats, bossWave = config.bosses.everyWaves;
    server.state.lives = SAFE_LIVES;
    server.state.wave = bossWave;
    server.state.intermissionRemainingMs = TICK_MS;
    const bossShown = await session.runUntil(() => session.clients.every(client => seesServerBoss(client, config, liveBossesIn(server.world)[0])));
    const serverBoss = liveBossesIn(server.world)[0];
    expect(bossShown && serverBoss?.kind === BossKind.HiveQueen,
        `the server's wave ${bossWave} ${stats.name} reaches both players as a ghost, with its HP bar on their HUDs`);
    if (serverBoss === undefined) return;
    const bossScale = extraPlayerScale(config.coop.playerScaling.bossHitPointsPerExtraPlayer, TWO_PLAYERS);
    const expectedHitPoints = scaledHitPoints(bossHitPointsAt(stats, FIRST_CYCLE) * bossScale, difficultyOf(server.world).bossHitPointsMultiplier);
    expect(server.state.wavePlayers === TWO_PLAYERS && serverBoss.maxHitPoints === expectedHitPoints,
        `the ${stats.name} fighting two players has ${serverBoss.maxHitPoints} hit points, x${bossScale} of one player's (expected ${expectedHitPoints})`);

    setServerBossHitPoints(server.world, Math.floor(serverBoss.maxHitPoints * stats.phaseTwoHitPointFraction));
    const phaseShown = await session.runUntil(() => liveBossesIn(server.world)[0]?.phase === BossPhase.Second
        && session.clients.every(client => seesServerBoss(client, config, liveBossesIn(server.world)[0]) && liveBossesIn(client.world)[0]?.woundedTint === stats.phaseTwoTint));
    expect(phaseShown, `the ${stats.name}'s phase two, tint and shorter HP bar reach both players`);

    const target = shipOf(server.world, bomber.owner)!;
    server.state.bombs = ONE_BOMB;
    setServerBossHitPoints(server.world, config.bosses.bombDamage);
    moveServerBoss(server.world, target.x + BOMB_TEST_OFFSET_UNITS, target.y);
    bomber.tap(Key.Space);
    const chained = new Set<CoopClient>();
    const defeated = await session.runUntil(() => {
        for (const client of session.clients) if (explosionChainsIn(client.world) > 0) chained.add(client);
        return liveBossesIn(server.world).length === 0 && chained.size === session.clients.length
            && session.clients.every(client => !client.screen.text().includes(BAR_NAME_PREFIX + stats.name));
    });
    expect(defeated, `a bomb that finishes the ${stats.name} plays its explosion chain on both players and clears their HP bars`);

    clearServerWave(server.world, server.state);
    const bonusShown = await session.runUntil(() => server.state.phase === SwarmPhase.Choosing
        && session.clients.every(client => client.state.phase === SwarmPhase.Choosing && client.state.augmentChoices.length === config.augments.choices));
    expect(bonusShown, `clearing the ${stats.name}'s wave offers both players the team's bonus augment pick`);
    const picks = augmentPicksAfterWave(config, bossWave);
    const resumed = await answerTeamOffers(session, bomber, Key.Num1, picks);
    expect(resumed && server.state.wave === bossWave + ONE_WAVE, `a player's ${picks} picks, the bonus one included, resume the team's game on wave ${server.state.wave}`);
}

function augmentPressesOf(world: World, player: number): number {
    const query = new EntityQuery(world, [ShipCommand, GhostOwner]);
    let presses = NO_PRESSES;
    query.stream({read: {command: ShipCommand, owner: GhostOwner}}).forEach(({command, owner}) => {
        if (owner.connectionId === player) presses = command.augmentPresses;
    });
    query.dispose();
    return presses;
}

async function checkClickedPick(session: CoopSession, clicker: CoopClient, other: CoopClient): Promise<void> {
    const {world, state} = session.server, offered = state.augmentChoices[SECOND_CHOICE], {augmentPicks, lives, bombs} = state;
    const pressesOf = (client: CoopClient): number => augmentPressesOf(world, client.owner);
    const clickerPresses = pressesOf(clicker), otherPresses = pressesOf(other);
    const panel = new EntityQuery(clicker.world, [SwarmAugmentChoice]), card = panel.getSingleton({choice: SwarmAugmentChoice}).choice.second;
    panel.dispose();
    const point = centerOf(clicker.world, card);
    pressPointer(clicker.world, point);
    await session.run(SETTLE_TICKS);
    const heldPhase = state.phase, heldPresses = pressesOf(clicker);
    releasePointer(clicker.world, point);
    const picked = await session.runUntil(() => state.phase === SwarmPhase.Playing && session.clients.every(client => client.state.phase === SwarmPhase.Playing));
    expect(heldPhase === SwarmPhase.Choosing && heldPresses === clickerPresses && picked && picksOf(state.augmentPicks, offered) === picksOf(augmentPicks, offered) + ONE_PICK
        && pressesOf(clicker) === clickerPresses + ONE_PICK && pressesOf(other) === otherPresses,
        `${clicker.label}'s click on a card picks it for the team on the server, through that player's command only (${pressesOf(clicker) - clickerPresses} and ${pressesOf(other) - otherPresses} picks sent)`);
    Object.assign(state, {augmentPicks, lives, bombs});
}

async function answerTeamOffers(session: CoopSession, chooser: CoopClient, answer: Key, offers: number): Promise<boolean> {
    const state = session.server.state;
    for (let offer = 0; offer < offers; offer++) {
        const queued = state.augmentOffersQueued;
        const shown = await session.runUntil(() => state.phase === SwarmPhase.Choosing && chooser.state.phase === SwarmPhase.Choosing
            && sameChoices(chooser.state.augmentChoices, state.augmentChoices));
        if (!shown) return false;
        chooser.tap(answer);
        if (!await session.runUntil(() => state.phase === SwarmPhase.Playing || state.augmentOffersQueued < queued)) return false;
    }
    return session.runUntil(() => state.phase === SwarmPhase.Playing && session.clients.every(client => client.state.phase === SwarmPhase.Playing));
}

class CoopServer {
    public constructor(public readonly world: World, public readonly server: NetworkServer, public readonly url: string) {
    }

    public get state(): SwarmState {
        return this.world.resources.get(SwarmState);
    }
}

class CoopClient {
    public readonly screen = new TerminalScreen(TERMINAL_SIZE.columns, TERMINAL_SIZE.rows);
    private held = new Set<Key>();

    public constructor(public readonly label: string, public readonly world: DebugWorld, public readonly client: NetworkClient, private readonly terminal: MemoryTerminal) {
    }

    public get state(): SwarmState {
        return this.world.resources.get(SwarmState);
    }

    public get options(): SwarmRunOptions {
        return this.world.resources.get(SwarmRunOptions);
    }

    public get input(): Input {
        return this.world.resources.getOrCreate(Input);
    }

    public get owner(): number {
        return this.client.connectionId;
    }

    public afterStep(): void {
        this.screen.write(this.terminal.text());
        this.terminal.clear();
    }

    public hold(keys: readonly Key[]): void {
        const next = new Set(keys);
        for (const key of this.held) if (!next.has(key)) this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
        for (const key of next) if (!this.held.has(key)) this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.held = next;
    }

    public tap(key: Key): void {
        this.input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS});
        this.input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    }

    public ownShip(): ShipView | undefined {
        return shipOf(this.world, this.owner);
    }

    public aimAtNearestEnemy(): void {
        const ship = this.ownShip();
        let nearest: {dx: number, dy: number, distance: number} | undefined;
        if (ship !== undefined) {
            for (const enemy of liveEnemiesIn(this.world)) {
                const dx = enemy.x - ship.x, dy = enemy.y - ship.y, distance = Math.hypot(dx, dy);
                if (nearest === undefined || distance < nearest.distance) nearest = {dx, dy, distance};
            }
        }
        if (nearest === undefined) {
            this.hold(NO_KEYS);
            return;
        }
        const octant = octantOf(nearest.dx, nearest.dy);
        const directionX = Math.cos(octant * OCTANT_RAD), directionY = Math.sin(octant * OCTANT_RAD);
        const along = nearest.dx * directionX + nearest.dy * directionY;
        const offAxisX = nearest.dx - along * directionX, offAxisY = nearest.dy - along * directionY;
        const keys = [...FIRE_KEYS_BY_OCTANT[octant]];
        if (Math.hypot(offAxisX, offAxisY) > ALIGN_TOLERANCE_UNITS) keys.push(...MOVE_KEYS_BY_OCTANT[octantOf(offAxisX, offAxisY)]);
        this.hold(keys);
    }

    public stats(): NetworkStats {
        return this.world.resources.getOrCreate(NetworkStats);
    }
}

class CoopSession {
    public readonly clients: CoopClient[] = [];

    public constructor(public readonly network: MemoryNetwork, public readonly server: CoopServer) {
    }

    public tick(): void {
        this.network.advance(TICK_MS);
        this.server.world.step(TICK_MS);
        for (const client of this.clients) {
            client.world.step(TICK_MS);
            client.afterStep();
        }
    }

    public async run(ticks: number): Promise<void> {
        for (let tick = 0; tick < ticks; tick++) {
            this.tick();
            await pendingWorkSettled();
        }
    }

    public async runUntil(done: () => boolean, maxTicks: number = MAX_WAIT_TICKS, beforeEachTick: () => void = () => undefined): Promise<boolean> {
        for (let tick = 0; tick < maxTicks; tick++) {
            if (done()) return true;
            beforeEachTick();
            this.tick();
            await pendingWorkSettled();
        }
        return done();
    }
}

async function choosePauseActionOn(session: CoopSession, client: CoopClient, action: SwarmPauseAction): Promise<boolean> {
    for (let press = 0; press < PAUSE_BUTTON_COUNT && focusedPauseActionIn(client.world) !== action; press++) {
        client.tap(Key.Down);
        await session.run(ONE_TICK);
    }
    const focused = focusedPauseActionIn(client.world) === action;
    client.tap(Key.Enter);
    await session.run(ONE_TICK);
    return focused;
}

function checkCoopHighScores(server: CoopServer, client: CoopClient, config: SwarmConfig): void {
    const difficulty = config.difficulties[server.state.difficulty].name, score = server.state.score;
    const book = client.world.resources.get(SaveData).load(HIGH_SCORES_DOCUMENT);
    const coop = highScoreTable(book, HighScoreMode.Coop, difficulty), solo = highScoreTable(book, HighScoreMode.Solo, difficulty);
    expect(score > 0 && coop.length === ONE_ENTRY && coop[0].score === score && solo.length === 0 && client.screen.text().includes(NEW_HIGH_SCORE),
        `the player saves the team's ${score} points in its own co-op table, not the solo one, and its game over screen marks them ${NEW_HIGH_SCORE} (${coop.length} co-op, ${solo.length} solo)`);
    expect(server.world.resources.tryGet(SaveData) === undefined, "the server keeps no save data");
}

function checkEasyCoopScore(client: CoopClient, config: SwarmConfig): void {
    const book = client.world.resources.get(SaveData).load(HIGH_SCORES_DOCUMENT), easy = config.difficulties[EASY_DIFFICULTY].name;
    const holding = config.difficulties.map(({name}) => name).filter(name => highScoreTable(book, HighScoreMode.Coop, name).some(entry => entry.score >= EASY_SCORE));
    expect(holding.length === ONE_ENTRY && holding[0] === easy && highScoreTable(book, HighScoreMode.Solo, easy).length === 0 && client.screen.text().includes(`CO-OP   ${easy}`),
        `a co-op score on ${easy} goes to the co-op ${easy} table only, which game over shows (${holding.join(", ")})`);
}

function checkCoopStats(client: CoopClient, wave: number): void {
    const stats = client.world.resources.get(SaveData).load(STATS_DOCUMENT);
    expect(stats.runs === ONE_ENTRY && stats.kills > 0 && stats.bestWave === wave && stats.playTimeMs > 0,
        `${client.label} saves the team's run once in its own stats (${stats.runs} runs, ${stats.kills} kills, wave ${stats.bestWave}, ${stats.playTimeMs} ms)`);
}

async function startServer(network: MemoryNetwork): Promise<CoopServer> {
    const {world, server, url} = await startSwarmServerWorld(network);
    return new CoopServer(world, server, url);
}

async function startClient(network: MemoryNetwork, label: string): Promise<CoopClient> {
    const terminal = new MemoryTerminal(TERMINAL_SIZE);
    const world = new App({platform: seededSwarmPlatform()}).createDebugWorld();
    const client = world.resources.insert(new NetworkClient(network.clientTransport, network.now));
    await startCellsDemo(world, new AnsiCellPresenter(terminal), SWARM_PROJECT);
    unlockEverySwarmOption(world);
    return new CoopClient(label, world, client, terminal);
}

function playsWithOwnPredictedShip(client: CoopClient): boolean {
    return client.client.state === NetworkClientState.Connected && client.ownShip()?.predicted === true
        && client.world.resources.get(SceneLoader).active()?.path === GAMEPLAY_SCENE;
}

function statusLineOf(client: CoopClient): string {
    return client.screen.text().split(LINE_BREAK).find(line => line.includes(HUD_STATUS_MARK))?.trim() ?? NO_STATUS_LINE;
}

function sameScoreEverywhere(session: CoopSession): boolean {
    const score = session.server.state.score;
    return session.clients.every(client => client.state.score === score && client.screen.text().includes(`SCORE ${score} `));
}

async function main(): Promise<void> {
    const network = new MemoryNetwork({seed: NETWORK_SEED, conditions: CONDITIONS});
    const server = await startServer(network);
    const session = new CoopSession(network, server);
    const first = await startClient(network, "first player");
    const second = await startClient(network, "second player");
    session.clients.push(first, second);
    const config = server.world.resources.get(SwarmConfig);
    const startLives = config.ship.startLives;

    await session.run(SETTLE_TICKS);
    expect(server.state.phase === SwarmPhase.Title && shipsIn(server.world).length === 0,
        `an empty server idles on its title phase with no ship (${server.state.phase})`);
    expect(server.world.resources.get(SceneLoader).active()?.path === GAMEPLAY_SCENE && shipsIn(server.world).length === 0,
        "the server runs the gameplay scene and removed its scene-placed ship");
    const positionStep = server.world.resources.get(NetworkSettings).positionQuantizeStep;
    expect(positionStep === NETWORK_POSITION_STEP_UNITS,
        `the network settings asset quantizes positions to the step ships snap to (${positionStep}, ships ${NETWORK_POSITION_STEP_UNITS})`);

    const bulwark = config.shipModels[BULWARK_MODEL], striker = config.shipModels[STRIKER_MODEL];
    const firstRunLives = startLives + bulwark.maxLivesAdded;
    first.tap(Key.D);
    second.tap(Key.D);
    await session.run(ONE_TICK);
    second.tap(Key.D);
    await session.run(SETTLE_TICKS);
    expect(first.options.ship === BULWARK_MODEL && second.options.ship === STRIKER_MODEL
        && first.screen.text().includes(`< ${bulwark.name} >`) && second.screen.text().includes(`< ${striker.name} >`),
        `on their title screens the first player picks the ${bulwark.name} and the second the ${striker.name}`);

    first.world.resources.get(SwarmConfig).ship.startLives = startLives + CLIENT_TUNED_LIVES;
    first.client.connect(server.url);
    const firstJoined = await session.runUntil(() => playsWithOwnPredictedShip(first), MAX_JOIN_TICKS);
    expect(firstJoined, `the first player joins into the gameplay scene with its own predicted ship (${first.client.state})`);
    const started = await session.runUntil(() => server.state.phase === SwarmPhase.Playing, MAX_JOIN_TICKS);
    expect(first.owner === FIRST_PLAYER && started && shipOf(server.world, FIRST_PLAYER)?.model === BULWARK_MODEL && server.state.lives === firstRunLives,
        `the first player to join starts the game on the server in the ${bulwark.name} it picked, with ${server.state.lives} team lives (${server.state.phase})`);
    const firstMirrored = await session.runUntil(() => first.state.phase === SwarmPhase.Playing);
    expect(firstMirrored && first.state.lives === firstRunLives, `the first player's HUD state follows the server's scoreboard (${first.state.phase}, ${first.state.lives} lives)`);
    expect(!server.state.customRun && !first.state.customRun && !first.screen.text().includes(CUSTOM_TEXT),
        "the server plays on its own settings, so a joining player's tuned start lives leave the co-op run uncustom and its HUD shows no CUSTOM");

    second.client.connect(server.url);
    const secondJoined = await session.runUntil(() => playsWithOwnPredictedShip(second)
        && shipsIn(first.world).length === TWO_SHIPS && shipsIn(second.world).length === TWO_SHIPS, MAX_JOIN_TICKS);
    expect(secondJoined, "the second player joins with its own predicted ship and both players see two ships");
    const serverArena = server.world.resources.get(SwarmArena), coopArena = config.coop;
    const arenasMatch = session.clients.every(client => {
        const arena = client.world.resources.get(SwarmArena);
        return arena.halfWidthUnits === serverArena.halfWidthUnits && arena.halfHeightUnits === serverArena.halfHeightUnits && arena.view.widthUnits > fullExtentOf(arena.halfWidthUnits);
    });
    expect(arenasMatch && fullExtentOf(serverArena.halfWidthUnits) === coopArena.arenaWidthUnits && fullExtentOf(serverArena.halfHeightUnits) === coopArena.arenaHeightUnits,
        `the server and both players play the ${coopArena.arenaWidthUnits}x${coopArena.arenaHeightUnits} co-op arena, though the players' screens are larger `
        + `(server ${fullExtentOf(serverArena.halfWidthUnits)}x${fullExtentOf(serverArena.halfHeightUnits)}, players ${session.clients.map(client => client.world.resources.get(SwarmArena).view.widthUnits).join(" and ")} wide)`);
    const serverShips = shipsIn(server.world);
    expect(serverShips.length === TWO_SHIPS && serverShips[0].name === `ship ${FIRST_PLAYER}` && serverShips[1].name === `ship ${SECOND_PLAYER}`,
        `the server spawned one named ship per player (${serverShips.map(ship => ship.name).join(", ")})`);
    expect(serverShips.length === TWO_SHIPS && (serverShips[0].x !== serverShips[1].x || serverShips[0].y !== serverShips[1].y),
        `the players' ships start apart (${serverShips.map(ship => `${ship.x},${ship.y}`).join(" and ")})`);
    expect(first.ownShip()?.predicted === true && shipOf(first.world, SECOND_PLAYER)?.interpolated === true,
        "the first player predicts its own ship and interpolates the other");
    const modelsShown = await session.runUntil(() => session.clients.every(client => {
        const models = client.world.resources.get(SwarmConfig).shipModels;
        return shipOf(client.world, FIRST_PLAYER)?.model === BULWARK_MODEL && shipOf(client.world, SECOND_PLAYER)?.model === STRIKER_MODEL
            && shipOf(client.world, FIRST_PLAYER)?.image === models[BULWARK_MODEL].sprite && shipOf(client.world, SECOND_PLAYER)?.image === models[STRIKER_MODEL].sprite;
    }));
    expect(shipOf(server.world, SECOND_PLAYER)?.model === STRIKER_MODEL && modelsShown,
        `each player's ship choice is honoured: the server runs a ${bulwark.name} and a ${striker.name} and both players draw them with their sprites`);

    const firstStart = shipOf(server.world, FIRST_PLAYER)!, secondStart = shipOf(server.world, SECOND_PLAYER)!;
    const firstMispredictionsBeforeMoving = first.stats().mispredictionCount, secondMispredictionsBeforeMoving = second.stats().mispredictionCount;
    first.hold([Key.D]);
    second.hold([Key.A]);
    await session.run(MOVE_TICKS);
    first.hold(NO_KEYS);
    second.hold(NO_KEYS);
    await session.run(SETTLE_TICKS);
    const firstMoved = shipOf(server.world, FIRST_PLAYER)!, secondMoved = shipOf(server.world, SECOND_PLAYER)!;
    expect(firstMoved.x > firstStart.x && secondMoved.x < secondStart.x,
        `each player's input moves its own ship on the server (${firstStart.x} -> ${firstMoved.x}, ${secondStart.x} -> ${secondMoved.x})`);
    const speedRatio = (firstMoved.x - firstStart.x) / (secondStart.x - secondMoved.x), expectedRatio = bulwark.moveSpeedMultiplier / striker.moveSpeedMultiplier;
    expect(Math.abs(speedRatio - expectedRatio) < SPEED_RATIO_TOLERANCE,
        `the server moves each ship at its own model's speed (the ${bulwark.name} covers x${speedRatio.toFixed(UNIT_DECIMALS)} of the ${striker.name}'s distance, expected x${expectedRatio.toFixed(UNIT_DECIMALS)})`);
    expect(first.ownShip()?.x === firstMoved.x && shipOf(second.world, FIRST_PLAYER)?.x === firstMoved.x,
        `the first ship settles where the server has it, predicted and interpolated (${first.ownShip()?.x}, ${shipOf(second.world, FIRST_PLAYER)?.x}, server ${firstMoved.x})`);
    expect(second.ownShip()?.x === secondMoved.x && shipOf(first.world, SECOND_PLAYER)?.x === secondMoved.x,
        `the second ship settles where the server has it, predicted and interpolated (${second.ownShip()?.x}, ${shipOf(first.world, SECOND_PLAYER)?.x}, server ${secondMoved.x})`);
    expect(first.stats().mispredictionCount === firstMispredictionsBeforeMoving && second.stats().mispredictionCount === secondMispredictionsBeforeMoving,
        `moving the ships mispredicts nothing (first ${firstMispredictionsBeforeMoving} -> ${first.stats().mispredictionCount}, second ${secondMispredictionsBeforeMoving} -> ${second.stats().mispredictionCount})`);
    await checkCoopAimMarkers(session, first, second, config);

    server.state.lives = SAFE_LIVES;
    server.state.intermissionRemainingMs = TICK_MS;
    const wave = await session.runUntil(() => liveEnemiesIn(server.world).length > 0 && session.clients.every(client => liveEnemiesIn(client.world).length > 0));
    expect(wave, `the server's wave shows on both players (${liveEnemiesIn(server.world).length} on the server, ${session.clients.map(client => liveEnemiesIn(client.world).length).join(" and ")} drawn)`);
    checkTwoPlayerWave(server, config);

    first.tap(Key.Escape);
    const pauseShown = await session.runUntil(() => pauseMenuOpenIn(first.world) && first.screen.text().includes(config.menu.coopPauseNote) && restartDisabledIn(first.world));
    const serverEnemies = enemyPositionsKey(server.world), firstEnemies = enemyPositionsKey(first.world), serverRunTimeMs = server.state.runTimeMs;
    await session.run(PAUSED_TICKS);
    expect(pauseShown && !first.state.paused && !server.state.paused && enemyPositionsKey(server.world) !== serverEnemies
        && enemyPositionsKey(first.world) !== firstEnemies && server.state.runTimeMs > serverRunTimeMs,
        `a player's pause menu says "${config.menu.coopPauseNote}", disables RESTART RUN, and freezes neither the server nor that player's game`);
    first.tap(Key.Escape);
    const pauseClosed = await session.runUntil(() => !pauseMenuOpenIn(first.world));
    expect(pauseClosed, "Esc closes the co-op pause menu");

    const killed = await session.runUntil(() => server.state.kills > 0, MAX_WAIT_TICKS, () => first.aimAtNearestEnemy());
    first.hold(NO_KEYS);
    expect(killed && server.state.score > 0, `the first player's bullets kill on the server (${server.state.kills} kills, score ${server.state.score})`);
    const scoreShown = await session.runUntil(() => sameScoreEverywhere(session));
    expect(scoreShown, `the shared score reaches both players' HUDs (server ${server.state.score}, ${session.clients.map(statusLineOf).join(" and ")})`);
    const comboShown = await session.runUntil(() => server.state.bestCombo > NO_COMBO && session.clients.every(client => client.state.bestCombo === server.state.bestCombo));
    expect(comboShown, `the team's best combo reaches both players (server ${server.state.bestCombo}, ${session.clients.map(client => client.state.bestCombo).join(" and ")})`);

    const showsNetworkStats = (client: CoopClient): boolean => client.screen.text().includes(NETWORK_STATS_PREFIX);
    expect(!session.clients.some(showsNetworkStats), "no player's HUD shows network numbers by default");
    for (const client of session.clients) client.world.resources.get(SwarmConfig).showFps = true;
    expect(await session.runUntil(() => session.clients.every(showsNetworkStats)), "with the frame rate shown, both players' HUDs show the network numbers too");
    for (const client of session.clients) client.world.resources.get(SwarmConfig).showFps = false;

    server.state.rerolls = ONE_REROLL;
    offerAugments(server.world, server.state);
    const offered = [...server.state.augmentChoices];
    const offerShown = await session.runUntil(() => session.clients.every(client => client.state.phase === SwarmPhase.Choosing
        && sameChoices(client.state.augmentChoices, offered) && client.state.rerolls === ONE_REROLL));
    first.tap(Key.R);
    const rerolled = await session.runUntil(() => server.state.rerolls === NO_REROLLS && !sameChoices(server.state.augmentChoices, offered)
        && session.clients.every(client => sameChoices(client.state.augmentChoices, server.state.augmentChoices) && client.state.rerolls === NO_REROLLS
            && client.screen.text().includes(NO_REROLLS_TEXT)));
    expect(offerShown && rerolled && server.state.augmentChoices.every(index => !offered.includes(index)),
        `the first player's reroll replaces the team's offer on the server and reaches both players (${offered.join(",")} -> ${server.state.augmentChoices.join(",")})`);

    await checkClickedPick(session, first, second);

    const magazine = config.augments.list.findIndex(augment => augment.magazineCapacityAdded > 0);
    server.state.augmentChoices = [magazine];
    server.state.phase = SwarmPhase.Choosing;
    const choiceShown = await session.runUntil(() => session.clients.every(client => client.state.phase === SwarmPhase.Choosing
        && client.state.augmentChoices[FIRST_CHOICE] === magazine && client.screen.text().includes(config.augments.list[magazine].name)));
    expect(choiceShown, `both players see the team's augment choice (${session.clients.map(client => client.state.augmentChoices.join(",")).join(" and ")})`);
    second.tap(Key.Num1);
    const picked = await session.runUntil(() => server.state.phase === SwarmPhase.Playing);
    const capacity = shipLoadoutOf(server.world, BULWARK_MODEL).magazineCapacity;
    const magazines = shipMagazinesIn(server.world);
    expect(picked && picksOf(server.state.augmentPicks, magazine) === ONE_PICK && capacity > NO_MAGAZINE && shipLoadoutOf(server.world, STRIKER_MODEL).magazineCapacity === capacity
        && magazines.length === TWO_SHIPS && magazines.every(shots => shots === capacity),
        `the second player's pick of ${config.augments.list[magazine].name} loads every ship's magazine on the server (${magazines.join(", ")} of ${capacity})`);
    const loadoutShared = await session.runUntil(() => session.clients.every(client => picksOf(client.state.augmentPicks, magazine) === ONE_PICK
        && shipLoadoutOf(client.world, BULWARK_MODEL).magazineCapacity === capacity && shipLoadoutOf(client.world, STRIKER_MODEL).magazineCapacity === capacity
        && client.state.phase === SwarmPhase.Playing));
    expect(loadoutShared, `every player's ship loadout takes the team's augment (${session.clients.map(client => shipLoadoutOf(client.world, STRIKER_MODEL).magazineCapacity).join(" and ")} shots)`);

    const bombsBefore = server.state.bombs;
    second.tap(Key.Space);
    const bombed = await session.runUntil(() => server.state.bombs < bombsBefore);
    expect(bombed, `the second player's bomb press drops one of the team's bombs on the server (${bombsBefore} -> ${server.state.bombs})`);
    const sawShockwave = new Set<CoopClient>();
    const shockwavesShown = await session.runUntil(() => {
        for (const client of session.clients) if (shockwavesIn(client.world) > 0) sawShockwave.add(client);
        return sawShockwave.size === session.clients.length;
    });
    expect(shockwavesShown, `both players draw the bomb's shockwave from the replicated bomb count (${sawShockwave.size} of ${session.clients.length})`);

    server.state.lives = startLives;
    const livesBefore = server.state.lives;
    const hit = await session.runUntil(() => server.state.lives < livesBefore);
    expect(hit, `an enemy reaching a ship costs the team a life (${livesBefore} -> ${server.state.lives})`);
    const livesShown = await session.runUntil(() => session.clients.every(client => client.state.lives === server.state.lives
        && client.screen.text().includes(`LIVES ${server.state.lives} `)));
    expect(livesShown, `both players' HUDs show the team's lives (${session.clients.map(client => client.state.lives).join(" and ")})`);
    const hitShip = shipsIn(server.world).find(ship => ship.hitsTaken > 0);
    expect(hitShip !== undefined, `the server counted the hit on the ship that was touched (${shipsIn(server.world).map(ship => ship.hitsTaken).join(", ")})`);

    server.state.lives = SAFE_LIVES;
    const clearedWave = server.state.wave;
    clearServerWave(server.world, server.state);
    const fieldCleared = await session.runUntil(() => server.state.intermissionRemainingMs > 0 && liveEnemiesIn(server.world).length === 0);
    const scheduledPicks = augmentPicksAfterWave(config, clearedWave);
    const offersSkipped = await answerTeamOffers(session, second, Key.X, scheduledPicks);
    expect(offersSkipped, `clearing wave ${clearedWave} offers the team its ${scheduledPicks} scheduled augment pick(s), which skips answer (${server.state.phase})`);
    server.state.intermissionRemainingMs = HELD_INTERMISSION_MS;
    expect(fieldCleared, "the server's field is cleared for the spitter shot checks");
    const shotPrefab = enemyShotPrefabOf(server.world);
    spawnOnServer(server.world, shotPrefab, FAR_SHOT_X_UNITS, FAR_SHOT_Y_UNITS);
    const shotShown = await session.runUntil(() => session.clients.every(client => enemyShotsIn(client.world) > 0));
    expect(shotShown, "a spitter shot spawned on the server reaches both players as a ghost");
    const vulnerable = await session.runUntil(() => everyShipVulnerable(server.world));
    const shotTarget = shipOf(server.world, SECOND_PLAYER)!;
    const livesBeforeShot = server.state.lives;
    spawnOnServer(server.world, shotPrefab, shotTarget.x, shotTarget.y);
    const shotHit = await session.runUntil(() => server.state.lives < livesBeforeShot);
    expect(vulnerable && shotHit && shipOf(server.world, SECOND_PLAYER)!.hitsTaken > shotTarget.hitsTaken,
        `a spitter shot hits whichever ship it reaches (${livesBeforeShot} -> ${server.state.lives} lives, second ship hits ${shotTarget.hitsTaken} -> ${shipOf(server.world, SECOND_PLAYER)?.hitsTaken})`);
    await checkDasherHitTints({player: "a co-op guest", simulated: server.world, shown: second.world, tickMs: TICK_MS, x: FAR_SHOT_X_UNITS, y: FAR_SHOT_Y_UNITS, tick: () => session.run(ONE_TICK)});
    await checkCoopBoss(session, config, second);
    server.state.intermissionRemainingMs = config.waves.intermissionMs;

    second.tap(Key.Escape);
    await session.runUntil(() => pauseMenuOpenIn(second.world) && focusedPauseActionIn(second.world) !== undefined);
    const quitChosen = await choosePauseActionOn(session, second, SwarmPauseAction.QuitToTitle);
    const left = await session.runUntil(() => shipsIn(server.world).length === ONE_SHIP && shipsIn(first.world).length === ONE_SHIP
        && second.client.state === NetworkClientState.Disconnected && second.state.phase === SwarmPhase.Title
        && second.world.resources.get(SceneLoader).active()?.path === TITLE_SCENE_FILE && second.screen.text().includes(fullLogoRow(config.hud.logo, FIRST_LOGO_ROW)));
    expect(quitChosen && left && second.client.closeReason === NetworkCloseReason.ClosedLocally && !pauseMenuOpenIn(second.world),
        `QUIT TO TITLE in the second player's pause menu disconnects it cleanly and shows its title screen (${second.client.state}, ${second.client.closeReason})`);
    expect(left && shipOf(server.world, SECOND_PLAYER) === undefined && shipOf(first.world, SECOND_PLAYER) === undefined,
        "a player leaving removes its ship on the server and on the other player");
    expect(aimMarkersIn(second.world).length === 0, `the player who left keeps no aim marker on its title screen (${describeAimMarkers(second.world)})`);
    checkCoopStats(second, server.state.wave);
    session.clients.splice(session.clients.indexOf(second), 1);

    server.state.lives = LAST_LIFE;
    const over = await session.runUntil(() => server.state.phase === SwarmPhase.GameOver);
    expect(over, `losing the team's last life ends the game (${server.state.phase})`);
    const overShown = await session.runUntil(() => first.state.phase === SwarmPhase.GameOver && first.screen.text().includes("GAME OVER"));
    expect(overShown, "the remaining player sees the game over screen");
    checkCoopHighScores(server, first, config);
    checkCoopStats(first, server.state.wave);

    first.options.difficulty = EASY_DIFFICULTY;
    await session.run(SETTLE_TICKS);
    first.tap(Key.R);
    const restarted = await session.runUntil(() => server.state.phase === SwarmPhase.Playing);
    expect(restarted && server.state.score === 0 && server.state.lives === firstRunLives, `the player's restart restarts the server's game (${server.state.phase}, score ${server.state.score}, ${server.state.lives} lives)`);
    const restartShown = await session.runUntil(() => first.state.phase === SwarmPhase.Playing && first.state.score === 0 && first.state.lives === firstRunLives);
    expect(restartShown, "the restarted game reaches the player");

    expect(server.state.difficulty === EASY_DIFFICULTY && first.state.difficulty === EASY_DIFFICULTY, `the restarted game plays the player's new choice (${config.difficulties[server.state.difficulty].name})`);
    server.state.score = EASY_SCORE;
    server.state.lives = LAST_LIFE;
    const overAgain = await session.runUntil(() => first.state.phase === SwarmPhase.GameOver && focusedGameOverActionIn(first.world) === SwarmGameOverAction.Retry);
    checkEasyCoopScore(first, config);
    first.tap(Key.Enter);
    const retried = await session.runUntil(() => server.state.phase === SwarmPhase.Playing && first.state.phase === SwarmPhase.Playing);
    expect(overAgain && retried, `RETRY on a player's game over screen restarts the server's game like R (${server.state.phase})`);
    server.state.lives = LAST_LIFE;
    await session.runUntil(() => first.state.phase === SwarmPhase.GameOver && focusedGameOverActionIn(first.world) === SwarmGameOverAction.Retry);
    first.tap(Key.D);
    await session.runUntil(() => focusedGameOverActionIn(first.world) === SwarmGameOverAction.Title);
    first.tap(Key.Enter);
    const leftFromGameOver = await session.runUntil(() => first.client.state === NetworkClientState.Disconnected && first.state.phase === SwarmPhase.Title && shipsIn(server.world).length === 0);
    expect(leftFromGameOver && first.client.closeReason === NetworkCloseReason.ClosedLocally, `TITLE on the game over screen leaves the co-op game cleanly (${first.client.state}, ${first.client.closeReason})`);

    log(`first player stats: ${formatNetworkStats(first.stats())}`);
    log(`server stats: ${formatNetworkStats(server.world.resources.getOrCreate(NetworkStats))}`);
    finishTest("swarm co-op integration test");
}

void main();
