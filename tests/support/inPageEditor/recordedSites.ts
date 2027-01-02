import {withEditorFolderHeaders} from "../../../src/toolchain/serve/editorFolderHeaders";
import {productionSiteResponder, VersionedCaching} from "../../../src/toolchain/serve/siteFiles";
import {ISOLATION_HEADERS} from "../../../src/hosts/desktop";
import {EDITOR_SITE_FOLDER} from "../../../src/toolchain/serve/editorFolderHeaders";
import type {SiteResponder} from "../../../src/editor/desktop";
import {workerHookOrNone} from "./workerHooks";

const LOOPBACK = "127.0.0.1";
const ANY_FREE_PORT = 0;
const EVERYBODY_MAY_READ = {"Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin"};

function permissiveAnswer(pathname: string): Response {
    const type = pathname.endsWith(".js") ? "text/javascript" : "text/html";
    return new Response(pathname.endsWith(".js") ? "export {};" : "<p>answered</p>", {headers: {...EVERYBODY_MAY_READ, ...ISOLATION_HEADERS, "Content-Type": type}});
}

async function withWorkerHook(request: Request, respond: SiteResponder): Promise<Response> {
    const hook = workerHookOrNone(new URL(request.url).pathname);
    if (hook === undefined) return await respond(request);
    const plainRequest = new Request(request);
    plainRequest.headers.delete("Accept-Encoding");
    const response = await respond(plainRequest);
    if (!response.ok) return response;
    const headers = new Headers(response.headers);
    headers.delete("Content-Length");
    return new Response(hook + await response.text(), {status: response.status, headers});
}

export class RecordedSites {
    public readonly asked: string[] = [];
    public readonly site: string;
    public readonly otherSite: string;
    private readonly servers: readonly ReturnType<typeof Bun.serve>[];

    public constructor(siteFolder: string) {
        const respond = withEditorFolderHeaders(productionSiteResponder(siteFolder, {headers: ISOLATION_HEADERS, versionedCaching: VersionedCaching.Forever}));
        const site = Bun.serve({port: ANY_FREE_PORT, hostname: LOOPBACK, fetch: async request => {
            const {pathname} = new URL(request.url);
            if (pathname.startsWith(EDITOR_SITE_FOLDER)) return await withWorkerHook(request, respond);
            this.asked.push(`site ${pathname}`);
            return permissiveAnswer(pathname);
        }});
        const other = Bun.serve({port: ANY_FREE_PORT, hostname: LOOPBACK, fetch: request => {
            const {pathname} = new URL(request.url);
            this.asked.push(`other site ${pathname}`);
            return permissiveAnswer(pathname);
        }});
        this.site = `http://${LOOPBACK}:${site.port}`;
        this.otherSite = `http://${LOOPBACK}:${other.port}`;
        this.servers = [site, other];
    }

    public takeAsked(): readonly string[] {
        return this.asked.splice(0);
    }

    public stop(): void {
        for (const server of this.servers) void server.stop(true);
    }
}
