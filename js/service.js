import { SERVICE_KEY } from "./config.js";

/**
 * Which phone numbers the page works on: the client's main number ("rooceptionist") or its Leasing
 * number ("leasing"). The server takes the same value as `service` and echoes it in every reply.
 */
export const SERVICES = ["rooceptionist", "leasing"];

const ARM_LABELS = {
  rooceptionist: { control: "Router", ab: "Router AB" },
  leasing: { control: "Leasing", ab: "Leasing AB" },
};

function readInitial() {
  const fromUrl = new URLSearchParams(window.location.search).get("service");
  if (SERVICES.includes(fromUrl)) return fromUrl;

  try {
    const saved = localStorage.getItem(SERVICE_KEY);
    if (SERVICES.includes(saved)) return saved;
  } catch {
    // Storage can be blocked; fall back to the default.
  }

  return "rooceptionist";
}

let current = readInitial();

export function currentService() {
  return current;
}

export function isLeasing() {
  return current === "leasing";
}

/** Switches the page to `service`, keeps it in the URL and remembers it on this device. */
export function setService(service) {
  if (!SERVICES.includes(service)) return;

  current = service;
  const url = new URL(window.location.href);
  if (service === "leasing") url.searchParams.set("service", service);
  else url.searchParams.delete("service");
  window.history.replaceState(null, "", url);

  try {
    localStorage.setItem(SERVICE_KEY, service);
  } catch {
    // Storage can be blocked; the URL still carries the choice.
  }
}

/** The storage key for this service: Rooceptionist keeps the old keys, so no cache is lost. */
export function serviceStorageKey(key) {
  return current === "leasing" ? `${key}:leasing` : key;
}

export function armLabel(target) {
  return ARM_LABELS[current][target === "ab" ? "ab" : "control"];
}
