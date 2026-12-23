import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {Int} from "../scene/fieldTypeAliases";

export const DEFAULT_JOIN_PORT = 7777;
export const DEFAULT_KEPT_RECENT_ADDRESSES = 4;

export class CoopSettings extends Resource {
    public defaultPort: Int = DEFAULT_JOIN_PORT;
    public keptRecentAddresses: Int = DEFAULT_KEPT_RECENT_ADDRESSES;
    public ownServerAddress = "your server";
    public unknownAddress = "the server";
    public noLanAddress = "port {port}, no network found";
    public joinFailedHeading = "COULD NOT JOIN";
    public hostFailedHeading = "COULD NOT HOST";
    public disconnectedHeading = "DISCONNECTED";
    public refused = "No server answered at {address}. Check the address, that the host is running and that port {port} is open on their firewall.";
    public timedOut = "{address} did not answer in time.";
    public closedByHost = "{address} closed the connection.";
    public versionMismatch = "{address} runs a different version. Everyone needs the same build.";
    public failed = "The connection to {address} failed: {detail}";
    public hostEnded = "The host ended the session.";
    public connectionLost = "Lost the connection to the host: {detail}";
}

export function coopSettingsOf(world: World): CoopSettings {
    return world.resources.getOrCreate(CoopSettings);
}
