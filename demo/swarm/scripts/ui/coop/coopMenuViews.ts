import {commandBufferOf} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {LocalGameServer} from "@jsengine/engine/network";
import {COLUMN_METRICS, formatHudText, UiInteractable, wrapTextLines} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import type {CoopMenuConfig} from "../../../generated/config";
import {showLabelText} from "../hud/hudLabels";
import {SwarmCoopAction, SwarmCoopTextRole, SwarmCoopView} from "./coopComponents";
import {SwarmCoopStage} from "./coopSession";
import type {SwarmCoopSession} from "./coopSession";
import type {CoopMenuParts} from "./coopMenuParts";
import {shownCoopAddress} from "./coopFailures";

const NO_TEXT = "";
const LINE_SEPARATOR = "\n";
const VIEWS: readonly SwarmCoopView[] = [SwarmCoopView.Join, SwarmCoopView.Busy, SwarmCoopView.Notice];

export interface CoopJoinTexts {
    readonly recent: readonly string[];
    readonly problem: string;
}

export function coopViewOf(session: SwarmCoopSession): SwarmCoopView {
    if (session.notice !== undefined) return SwarmCoopView.Notice;
    const busy = session.stage === SwarmCoopStage.StartingServer || session.stage === SwarmCoopStage.Connecting;
    return busy && !session.leaving ? SwarmCoopView.Busy : SwarmCoopView.Join;
}

function setShown(world: World, entity: Entity, shown: boolean): void {
    const entityManager = world.entityManager;
    if (!entityManager.exists(entity) || entityManager.isEnabled(entity) === shown) return;
    commandBufferOf(world).setEnabledState(entity, shown);
}

function hostNoteOf(world: World, menu: CoopMenuConfig, hints: HudValues): string {
    const local = world.resources.tryGet(LocalGameServer);
    if (local === undefined) return NO_TEXT;
    const reason = local.unavailableReason;
    if (reason !== undefined) return formatHudText(menu.hostUnavailableFormat, {reason});
    return formatHudText(menu.hostNote, {...hints, port: local.defaultPort});
}

function busyTextOf(menu: CoopMenuConfig, session: SwarmCoopSession): string {
    if (session.stage === SwarmCoopStage.StartingServer) return formatHudText(menu.startingFormat, {port: session.port});
    return formatHudText(menu.connectingFormat, {address: shownCoopAddress(menu, session)});
}

export class CoopMenuTexts {
    public constructor(private readonly world: World, private readonly parts: CoopMenuParts, private readonly menu: CoopMenuConfig, private readonly hints: HudValues) {
    }

    public showView(view: SwarmCoopView): void {
        for (const each of VIEWS) setShown(this.world, this.parts.panel(each), each === view);
    }

    public showHostButton(): void {
        const local = this.world.resources.tryGet(LocalGameServer), button = this.parts.button(SwarmCoopAction.Host);
        setShown(this.world, button, local !== undefined);
        const interactable = this.world.entityManager.getComponent<UiInteractable>(button, UiInteractable);
        const disabled = local?.unavailableReason !== undefined;
        if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
    }

    public showJoin(join: CoopJoinTexts): void {
        const recent = join.recent.length === 0 ? NO_TEXT : formatHudText(this.menu.recentFormat, {addresses: join.recent.join(this.menu.addressSeparator)});
        this.showOptional(SwarmCoopTextRole.Recent, recent);
        this.showOptional(SwarmCoopTextRole.Problem, join.problem);
        this.showOptional(SwarmCoopTextRole.HostNote, hostNoteOf(this.world, this.menu, this.hints));
        this.show(SwarmCoopTextRole.JoinHint, String(this.hints.coopMenu));
    }

    public showBusy(session: SwarmCoopSession): void {
        this.show(SwarmCoopTextRole.Busy, busyTextOf(this.menu, session));
        this.show(SwarmCoopTextRole.BusyHint, String(this.hints.coopBusy));
    }

    public showNotice(session: SwarmCoopSession): void {
        this.show(SwarmCoopTextRole.NoticeHeading, session.notice?.heading ?? NO_TEXT);
        this.show(SwarmCoopTextRole.NoticeMessage, session.notice?.message ?? NO_TEXT);
        this.show(SwarmCoopTextRole.NoticeHint, String(this.hints.coopNotice));
    }

    private show(role: SwarmCoopTextRole, text: string): void {
        showLabelText(this.world, this.parts.text(role), wrapTextLines(text, this.menu.textColumns, COLUMN_METRICS).join(LINE_SEPARATOR));
    }

    private showOptional(role: SwarmCoopTextRole, text: string): void {
        this.show(role, text);
        setShown(this.world, this.parts.text(role), text !== NO_TEXT);
    }
}
