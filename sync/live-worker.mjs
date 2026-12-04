const SOURCE = "https://ruz.narfu.ru/";
const GROUPS = { "111621": "20991", "111619": "20994" };
const BROWSER_ORIGIN = "https://ysflos.github.io";
const CACHE_SECONDS = 30;
const MAX_BYTES = 4_000_000;
const COURSE_DURATION = 95 * 60_000;

function readDate(value, property) {
  if (!value) return NaN;
  const parts = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value);
  if (!parts) return NaN;
  const [, year, month, day, hour = "09", minute = "00", second = "00", utc] = parts;
  const zone = /(?:^|;)TZID=(?:UTC|Etc\/UTC)(?:;|$)/i.test(property || "") ? "Z" : "+03:00";
  return Date.parse(year + "-" + month + "-" + day + "T" + hour + ":" + minute + ":" + second + (utc || zone));
}

function unescapeText(value = "") {
  return value.replace(/\\([nN,;\\])/g, (_, char) => /[nN]/.test(char) ? "\n" : char).trim();
}

function language(subject, stream) {
  const name = subject.toLowerCase();
  const section = stream.toLowerCase();
  if (name.includes("немец")) return "de";
  if (name.includes("англ")) return "en";
  if (name.includes("русск")) return "ru";
  if (section.includes("нем")) return "de";
  if (section.includes("англ")) return "en";
  if (section.includes("рус")) return "ru";
  return null;
}

function readEvent(fields) {
  const start = readDate(fields.DTSTART?.value, fields.DTSTART?.property);
  if (!Number.isFinite(start)) return null;
  const until = readDate(fields.DTEND?.value, fields.DTEND?.property);
  const desc = unescapeText(fields.DESCRIPTION?.value);
  const lines = desc.split("\n").map(line => line.trim());
  let subject = unescapeText(fields.SUMMARY?.value);
  let room = unescapeText(fields.LOCATION?.value);
  let type = desc;
  let teacher = "";
  let stream = "";
  let pair = 0;
  if (lines.length >= 4) {
    pair = Number(lines[0].match(/\d+/)?.[0] || 0);
    stream = lines[1];
    if (lines.length >= 6) {
      subject = lines[2] || subject;
      type = lines[3];
      teacher = lines[4];
      room = lines[5] || room;
    } else {
      type = lines[2];
      teacher = lines[3];
    }
  }
  const end = Number.isFinite(until) ? until : start + COURSE_DURATION;
  return { start, end, pair, subject, type, room, teacher, stream, lang: language(subject, stream) };
}

export function parseCalendar(input) {
  const calendar = input.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").trim();
  if (!calendar.startsWith("BEGIN:VCALENDAR\n") || !calendar.endsWith("\nEND:VCALENDAR")) {
    throw new Error("Unexpected calendar response");
  }
  const events = [];
  const seen = new Set();
  let fields = null;
  let eventCount = 0;
  for (const line of calendar.split("\n")) {
    if (line === "BEGIN:VEVENT") {
      fields = {};
      eventCount++;
    } else if (line === "END:VEVENT" && fields) {
      const event = readEvent(fields);
      if (event) {
        const key = JSON.stringify([event.start, event.subject, event.room, event.stream, event.teacher, event.type]);
        if (!seen.has(key)) {
          events.push(event);
          seen.add(key);
        }
      }
      fields = null;
    } else if (fields) {
      const colon = line.indexOf(":");
      if (colon < 1) continue;
      const property = line.slice(0, colon);
      const key = property.split(";", 1)[0].toUpperCase();
      if (["DTSTART", "DTEND", "DESCRIPTION", "SUMMARY", "LOCATION"].includes(key)) {
        fields[key] ??= { property, value: line.slice(colon + 1) };
      }
    }
  }
  if (!events.length && eventCount) throw new Error("Calendar events could not be parsed");
  return events.sort((left, right) => left.start - right.start || left.pair - right.pair);
}

async function download(oid, code) {
  let url = new URL("?icalendar&oid=" + oid + "&cod=" + code, SOURCE);
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 8000);
  try {
    for (let step = 0; step < 4; step++) {
      const response = await fetch(url, {
        redirect: "manual",
        signal: abort.signal,
        headers: { Accept: "text/calendar", "User-Agent": "SAFU-Schedule-Web/1.0" },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("Location");
        if (!location) throw new Error("Missing source redirect");
        url = new URL(location, url);
        if (url.origin !== new URL(SOURCE).origin) throw new Error("Unexpected source host");
        continue;
      }
      if (!response.ok) throw new Error("School returned HTTP " + response.status);
      const reader = response.body?.getReader();
      if (!reader) throw new Error("Empty school response");
      const decoder = new TextDecoder();
      let bytes = 0;
      let text = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BYTES) {
          await reader.cancel();
          throw new Error("Calendar exceeds maximum size");
        }
        text += decoder.decode(value, { stream: true });
      }
      return parseCalendar(text + decoder.decode());
    }
    throw new Error("Too many source redirects");
  } finally {
    clearTimeout(timer);
  }
}

function json(body, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Access-Control-Allow-Origin": BROWSER_ORIGIN,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

let pending;
async function freshSnapshot() {
  const groups = await Promise.all(Object.entries(GROUPS).map(async ([code, oid]) => [code, await download(oid, code)]));
  return JSON.stringify({ groups: Object.fromEntries(groups), syncedAt: new Date().toISOString() });
}

export default {
  async fetch(request, env, context) {
    const url = new URL(request.url);
    if (url.pathname === "/" && request.method === "GET") {
      return new Response(null, { status: 302, headers: { Location: "https://ysflos.github.io/safu-schedule/" } });
    }
    if (url.pathname !== "/schedule.json" || request.method !== "GET") {
      return json('{"error":"Not found"}', 404);
    }

    const cache = globalThis.caches?.default;
    const key = new Request(url.origin + url.pathname);
    try {
      const previous = await cache?.match(key).catch(() => null);
      if (previous) return json(previous.body);
      pending ??= freshSnapshot().finally(() => { pending = null; });
      const body = await pending;
      if (cache && context) {
        context.waitUntil(cache.put(key, new Response(body, {
          headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=" + CACHE_SECONDS },
        })).catch(() => {}));
      }
      return json(body);
    } catch (error) {
      console.warn("School schedule unavailable:", error.message);
      return json('{"error":"School schedule unavailable"}', 502);
    }
  },
};
