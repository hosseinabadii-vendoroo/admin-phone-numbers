import { currentService } from "./service.js";

export function httpErrorMessage(status, data, text, statusText) {
  const detail = data?.detail ?? data?.message ?? text ?? statusText;
  const detailText = typeof detail === "string" ? detail : JSON.stringify(detail);

  return `HTTP ${status}: ${detailText}`;
}

export async function fetchJson(auth, method, path, body, signal) {
  const base = String(auth?.baseUrl || "").trim().replace(/\/$/, "");
  let token = String(auth?.token || "").trim();

  if (!base) throw new Error("Base URL is required");
  if (!token) throw new Error("Bearer token is required");

  if (/^bearer\s+/i.test(token)) {
    token = token.replace(/^bearer\s+/i, "").trim();
  }

  if (!token) throw new Error("Bearer token is required");

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: "application/json",
  };
  const init = { method, headers };

  if (signal) init.signal = signal;

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(body);
  }

  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let data = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }

  return { ok: response.ok, status: response.status, data, text };
}

export async function apiRequest(auth, method, path, body) {
  const result = await fetchJson(auth, method, path, body);

  if (!result.ok) {
    throw new Error(httpErrorMessage(result.status, result.data, result.text, ""));
  }

  checkServiceEcho(auth, result.data);

  return result.data;
}

const LEASING_UNSUPPORTED =
  "This server doesn't handle Leasing numbers yet: it answered for the main number, so the page stopped. Nothing was changed.";

/** Base URLs whose server answered a Leasing request as Leasing. */
const leasingServers = new Set();

function serverKey(auth) {
  return String(auth?.baseUrl || "").trim().replace(/\/+$/, "");
}

/**
 * In the Leasing view every reply must say `service: "leasing"`. A server from before Leasing
 * ignores `service` and answers for the client's main number, so its reply is refused here and
 * never reaches the cache or the table.
 */
function checkServiceEcho(auth, data) {
  if (currentService() !== "leasing") return;
  if (data?.service !== "leasing") throw new Error(LEASING_UNSUPPORTED);

  leasingServers.add(serverKey(auth));
}

/**
 * Before a change in the Leasing view, makes sure the server handles Leasing (one read, once per
 * base URL). An old server would apply the change to the main number instead.
 */
async function ensureServiceSupported(auth) {
  if (currentService() !== "leasing" || leasingServers.has(serverKey(auth))) return;

  await apiRequest(auth, "GET", withService("/api/admin/phone-numbers/rooceptionist-clients"));
}

/** Adds `service` to a GET path in the Leasing view; the server's default is Rooceptionist. */
function withService(path, params = new URLSearchParams()) {
  if (currentService() === "leasing") params.set("service", "leasing");
  const query = params.toString();

  return query ? `${path}?${query}` : path;
}

/** Adds `service` to a POST body in the Leasing view. */
function bodyWithService(body) {
  return currentService() === "leasing" ? { ...body, service: "leasing" } : body;
}

/** A POST that changes numbers: checks Leasing support first, then sends `service`. */
async function postChange(auth, path, body) {
  await ensureServiceSupported(auth);

  return apiRequest(auth, "POST", path, bodyWithService(body));
}

function statusQuery(clientIds, twilio) {
  const params = new URLSearchParams({ client_ids: clientIds.join(",") });

  if (twilio) {
    params.set("twilio_account_sid", twilio.twilio_account_sid);
    params.set("twilio_auth_token", twilio.twilio_auth_token);
  }

  return withService("/api/admin/phone-numbers/phone-number-status", params);
}

/** Like getPhoneNumberStatus but returns the raw result (for 429 handling); a reply for the wrong service throws. */
export async function fetchPhoneNumberStatus(auth, clientIds, twilio) {
  const result = await fetchJson(auth, "GET", statusQuery(clientIds, twilio));
  if (result.ok) checkServiceEcho(auth, result.data);

  return result;
}

export function getPhoneNumberStatus(auth, clientIds, twilio) {
  return apiRequest(auth, "GET", statusQuery(clientIds, twilio));
}

export async function getRooceptionistClientIds(auth) {
  const data = await apiRequest(auth, "GET", withService("/api/admin/phone-numbers/rooceptionist-clients"));

  if (!Array.isArray(data?.client_ids)) {
    throw new Error("Client list response had no client_ids array");
  }

  const ids = data.client_ids.map(Number).filter((id) => Number.isInteger(id) && id > 0);
  if (!ids.length) throw new Error("Client list response was empty");

  return ids;
}

export function importElevenlabs(auth, clientIds, forwardVoice, twilio) {
  const body = {
    client_ids: clientIds,
    forward_voice: forwardVoice,
  };

  if (twilio) Object.assign(body, twilio);

  return postChange(auth, "/api/admin/phone-numbers/import-elevenlabs", body);
}

export function switchPhoneProvider(auth, clientIds, provider, forwardVoice, twilio) {
  const body = {
    client_ids: clientIds,
    provider,
    forward_voice: forwardVoice,
  };

  if (twilio) Object.assign(body, twilio);

  return postChange(auth, "/api/admin/phone-numbers/switch-phone-provider", body);
}

export function assignArm(auth, clientIds, arm, dryRun) {
  return postChange(auth, "/api/admin/phone-numbers/assign-arm", {
    client_ids: clientIds,
    arm,
    dry_run: dryRun,
  });
}
