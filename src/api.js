const BASE = "/support/api";

// The portal login lives on the same origin, so the bot can read the patient ID itself.
// TODO: set this to the localStorage key where the portal stores the logged-in user.
const PORTAL_UID_KEY = "user";

// TODO(REAL-AUTH): DUMMY. User id from the dummy login. The real login gives the user id instead.
let loginUid = "";

export function portalUid() {
  if (loginUid) return loginUid;
  const valid = (v) => (v != null && /^[\w-]{1,64}$/.test(String(v)) ? String(v) : ""); // rejects tokens (they contain dots)
  const fromUrl = valid(new URLSearchParams(window.location.search).get("uid"));
  if (fromUrl) return fromUrl;
  try {
    const raw = localStorage.getItem(PORTAL_UID_KEY);
    if (!raw) return "";
    try {
      const obj = JSON.parse(raw);
      return valid(obj && typeof obj === "object" ? obj.id ?? obj._id ?? obj.user_id ?? obj.patient_id : obj);
    } catch {
      return valid(raw);
    }
  } catch {
    return "";
  }
}
let csrfToken = "";
let genericError = "";

// Prefer the live csrftoken cookie (always current); fall back to the token from /config/.
function csrf() {
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : csrfToken;
}

export async function getConfig() {
  const res = await fetch(`${BASE}/config/`, { credentials: "same-origin" });
  if (!res.ok) throw new Error("Could not connect.");
  const data = await res.json();
  csrfToken = data.csrf_token;
  genericError = data.ui.error_generic;
  return data;
}

export async function post(path, body) {
  const res = await fetch(`${BASE}/${path}/`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRFToken": csrf() },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || genericError);
  return data;
}

// Voice: audio blob -> { text }. The browser sets Content-Type itself (multipart boundary).
export async function postAudio(blob) {
  const form = new FormData();
  form.append("audio", blob, blob.type.includes("mp4") ? "voice.m4a" : "voice.webm");
  const res = await fetch(`${BASE}/transcribe/`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "X-CSRFToken": csrf() },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || genericError);
  return data;
}

// Text to speech: bot reply text -> MP3 blob.
export async function postSpeak() {
  // The server speaks its own last approved reply, so no text is sent.
  const res = await fetch(`${BASE}/speak/`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRFToken": csrf() },
    body: "{}",
  });
  if (!res.ok) throw new Error(genericError);
  return res.blob();
}


// Who is logged in? Real endpoint, it stays when the real login is connected.
export async function getMe() {
  try {
    const res = await fetch(`${BASE}/me/`, { credentials: "same-origin" });
    const data = await res.json();
    loginUid = data.logged_in ? data.user_id : "";
    return data.logged_in ? data : null;
  } catch {
    return null;
  }
}

// TODO(REAL-AUTH): DUMMY. Remove dummyLogin and dummyLogout when the real login is connected.
export async function dummyLogin(role, userId) {
  const data = await post("dummy-login", { role, user_id: userId });
  loginUid = data.user_id;
  return data;
}

export async function dummyLogout() {
  try {
    await post("dummy-logout", {});
  } finally {
    loginUid = "";
  }
}