import {hidesPathParts} from "../../hosts/desktop";

type RequestAnswer = Promise<Response | undefined>;

const HTTP_BAD_REQUEST = 400;
const HTTP_INTERNAL_ERROR = 500;
const HTTP_NOT_FOUND = 404;
const UNREADABLE_ADDRESS_TEXT = "This address cannot be read";
const NOT_FOUND_TEXT = "Not found";
const FAILED_REQUEST_TEXT = "The server could not answer this request";
const SHOW_SOURCE_ON_FAILURE = false;

function failedRequestAnswer(error: unknown): Response {
    console.error("a request failed:", error);
    return new Response(FAILED_REQUEST_TEXT, {status: HTTP_INTERNAL_ERROR});
}

export const PLAIN_FAILURE_ANSWERS = {development: SHOW_SOURCE_ON_FAILURE, error: failedRequestAnswer} as const;

export function answeringReadableAddresses(fetch: (request: Request, server: Bun.Server) => RequestAnswer): (request: Request, server: Bun.Server) => RequestAnswer {
    return async (request, server) => {
        if (!URL.canParse(request.url)) return new Response(UNREADABLE_ADDRESS_TEXT, {status: HTTP_BAD_REQUEST});
        return await fetch(request, server);
    };
}

export function answeringPlainPaths<Server>(fetch: (request: Request, server: Server) => RequestAnswer): (request: Request, server: Server) => RequestAnswer {
    return async (request, server) => hidesPathParts(new URL(request.url).pathname) ? new Response(NOT_FOUND_TEXT, {status: HTTP_NOT_FOUND}) : await fetch(request, server);
}
