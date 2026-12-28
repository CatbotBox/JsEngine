const SITE_FOLDER_URL = process.env.JSENGINE_VERIFY_SITE!;
const fetchFromServer = globalThis.fetch;

(globalThis as {fetch: unknown}).fetch = (url: string, options?: RequestInit): Promise<Response> => fetchFromServer(new URL(url, SITE_FOLDER_URL), options);
