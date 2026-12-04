const AGENT_ROUTES = Object.freeze({
  queryAgents: ["POST", "/v1/agents/query"],
  retrieveAgent: ["GET", "/v1/agents/{agent_id}"],
  retrieveAgentInsights: ["GET", "/v1/agents/{agent_id}/insights"],
  updateAgent: ["PATCH", "/v1/agents/{agent_id}"],
  updateAgentStatus: ["PATCH", "/v1/agents/{agent_id}/status"],
  updateAgentCreditLimit: ["PATCH", "/v1/agents/{agent_id}/credit_limit"],
  deleteAgent: ["DELETE", "/v1/agents/{agent_id}"],
  batchManageAgents: ["POST", "/v1/agents/batch"],
  createOrUpdateSession: ["POST", "/v1/sessions"],
  retrieveSession: ["GET", "/v1/sessions/{session_id}"],
  querySessions: ["POST", "/v1/sessions/query"],
  querySessionEvents: ["POST", "/v1/sessions/{session_id}/events/query"],
  cancelSession: ["POST", "/v1/sessions/{session_id}/cancel"]
});

export const NOTION_AGENT_API_OPERATIONS = Object.freeze(Object.entries(AGENT_ROUTES).map(([name, [method, path]]) => Object.freeze({ name, method, path })));

function queryString(values) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values || {})) {
    if (value === undefined || value === null) continue;
    if (typeof value === "object") params.set(key, JSON.stringify(value));
    else params.set(key, String(value));
  }
  const serialized = params.toString();
  return serialized ? `?${serialized}` : "";
}

/**
 * Small, opt-in client for Notion's Agent and Session APIs. Credentials and the
 * Notion API version must be supplied by the trusted caller; this module has no
 * prompt, agent choice, retries, polling loop, or credential discovery.
 */
export function createNotionAgentClient({ token, notionVersion, fetchImpl = globalThis.fetch, baseUrl = "https://api.notion.com" } = {}) {
  if (!token || typeof token !== "string") throw new TypeError("A Notion API token is required");
  if (!notionVersion || typeof notionVersion !== "string") throw new TypeError("A Notion-Version value is required");
  if (typeof fetchImpl !== "function") throw new TypeError("A Fetch-compatible function is required");
  const origin = new URL(baseUrl);
  if (origin.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) throw new TypeError("The Notion API origin must use HTTPS");

  async function send(name, args = {}) {
    const route = AGENT_ROUTES[name];
    if (!route) throw new TypeError(`Unknown Notion Agent API operation: ${name}`);
    const [method, template] = route;
    const identifiers = args.path || {};
    const path = template.replace(/\{([^}]+)\}/g, (_, key) => {
      if (identifiers[key] === undefined || identifiers[key] === null || identifiers[key] === "") throw new TypeError(`Missing path parameter: ${key}`);
      return encodeURIComponent(String(identifiers[key]));
    });
    const suffix = method === "GET" || method === "DELETE" ? queryString(args.query) : "";
    const headers = new Headers(args.headers || {});
    headers.set("Authorization", `Bearer ${token}`);
    headers.set("Notion-Version", notionVersion);
    if (args.stream) headers.set("Accept", "text/event-stream");
    else headers.set("Accept", "application/json");
    const hasBody = !["GET", "DELETE"].includes(method) && args.body !== undefined;
    if (hasBody) headers.set("Content-Type", "application/json");
    const url = new URL(path + suffix, origin);
    return fetchImpl(url, {
      method,
      headers,
      ...(hasBody ? { body: JSON.stringify(args.body) } : {}),
      signal: args.signal
    });
  }

  const client = {};
  for (const [name] of Object.entries(AGENT_ROUTES)) {
    client[name] = (args = {}) => send(name, args);
  }
  return Object.freeze(client);
}

