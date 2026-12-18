import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { tmpdir } from "node:os";
import type { GameState, Side } from "./game/adugo";

export interface RoomRecord {
  code: string;
  host_id: string;
  host_name: string;
  host_user_id?: string | null;
  host_avatar?: string | null;
  host_side: Side;
  guest_id: string | null;
  guest_name: string | null;
  guest_user_id?: string | null;
  guest_avatar?: string | null;
  state: GameState;
  status: "waiting" | "playing" | "finished";
  winner: Side | null;
  forfeit_by?: Side | null;
  start_announced?: boolean;
  result_announced?: boolean;
  updated_at: number;
}

const TTL_MS = 7 * 24 * 60 * 60 * 1000;
const ROOMS_FILE = process.env.TUPAN_ROOMS_FILE || join(tmpdir(), "tupan-rooms.json");

const rooms = new Map<string, RoomRecord>();
const subscribers = new Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>();
const encoder = new TextEncoder();
let loaded = false;

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  try {
    if (!existsSync(ROOMS_FILE)) return;
    const raw = JSON.parse(readFileSync(ROOMS_FILE, "utf8")) as Record<string, RoomRecord>;
    const cutoff = Date.now() - TTL_MS;
    for (const [code, room] of Object.entries(raw)) {
      if (room && typeof room.updated_at === "number" && room.updated_at >= cutoff) {
        rooms.set(code, room);
      }
    }
  } catch {
    // Ignore corrupt cache file on startup
  }
}

function persistRooms() {
  const cutoff = Date.now() - TTL_MS;
  for (const [code, room] of rooms.entries()) {
    if (room.updated_at < cutoff) rooms.delete(code);
  }
  try {
    mkdirSync(dirname(ROOMS_FILE), { recursive: true });
    writeFileSync(ROOMS_FILE, JSON.stringify(Object.fromEntries(rooms)), "utf8");
  } catch {
    // Best-effort persistence
  }
}

function notifyRoom(code: string, room: RoomRecord) {
  const subs = subscribers.get(code);
  if (!subs || subs.size === 0) return;
  const payload = encoder.encode(`data: ${JSON.stringify(room)}\n\n`);
  for (const ctrl of [...subs]) {
    try {
      ctrl.enqueue(payload);
    } catch {
      subs.delete(ctrl);
    }
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST, PATCH, OPTIONS",
      "access-control-allow-headers": "content-type",
    },
  });
}

export async function handleRoomsApi(request: Request): Promise<Response | null> {
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/rooms")) return null;
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, PATCH, OPTIONS",
        "access-control-allow-headers": "content-type",
      },
    });
  }

  ensureLoaded();

  if (url.pathname === "/api/rooms" && request.method === "POST") {
    const body = (await request.json().catch(() => null)) as Partial<RoomRecord> | null;
    const code = String(body?.code ?? "").trim().toUpperCase();
    if (!code || !body?.host_id || !body?.host_name || !body?.host_side || !body?.state) {
      return json({ error: "Dados inválidos para criar sala." }, 400);
    }
    if (rooms.has(code)) {
      return json({ error: "duplicate" }, 409);
    }
    const room: RoomRecord = {
      code,
      host_id: body.host_id,
      host_name: body.host_name,
      host_user_id: body.host_user_id ?? null,
      host_avatar: body.host_avatar ?? null,
      host_side: body.host_side,
      guest_id: null,
      guest_name: null,
      guest_user_id: null,
      guest_avatar: null,
      state: body.state,
      status: "waiting",
      winner: null,
      forfeit_by: null,
      start_announced: false,
      result_announced: false,
      updated_at: Date.now(),
    };
    rooms.set(code, room);
    persistRooms();
    return json(room, 201);
  }

  const streamMatch = /^\/api\/rooms\/([A-Z0-9_-]+)\/stream$/i.exec(url.pathname);
  if (streamMatch && request.method === "GET") {
    const code = streamMatch[1].toUpperCase();
    let ctrlRef: ReadableStreamDefaultController<Uint8Array> | null = null;
    let heartbeat: ReturnType<typeof setInterval> | null = null;

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        ctrlRef = controller;
        let set = subscribers.get(code);
        if (!set) {
          set = new Set();
          subscribers.set(code, set);
        }
        set.add(controller);

        const current = rooms.get(code);
        if (current) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(current)}\n\n`));
        }

        heartbeat = setInterval(() => {
          try {
            controller.enqueue(encoder.encode(": ping\n\n"));
          } catch {
            if (heartbeat) clearInterval(heartbeat);
          }
        }, 20000);
      },
      cancel() {
        if (heartbeat) clearInterval(heartbeat);
        if (ctrlRef) subscribers.get(code)?.delete(ctrlRef);
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
      },
    });
  }

  const roomMatch = /^\/api\/rooms\/([A-Z0-9_-]+)$/i.exec(url.pathname);
  if (roomMatch) {
    const code = roomMatch[1].toUpperCase();
    const existing = rooms.get(code);

    if (request.method === "GET") {
      if (!existing) return json({ error: "Sala não encontrada." }, 404);
      return json(existing);
    }

    if (request.method === "PATCH") {
      if (!existing) return json({ error: "Sala não encontrada." }, 404);
      const patch = (await request.json().catch(() => null)) as
        | (Partial<RoomRecord> & { onlyIfNoGuest?: boolean })
        | null;
      if (!patch) return json({ error: "Corpo inválido." }, 400);
      if (patch.onlyIfNoGuest && existing.guest_id) {
        return json(existing);
      }

      const updated: RoomRecord = {
        ...existing,
        ...(patch.guest_id !== undefined ? { guest_id: patch.guest_id } : {}),
        ...(patch.guest_name !== undefined ? { guest_name: patch.guest_name } : {}),
        ...(patch.guest_user_id !== undefined ? { guest_user_id: patch.guest_user_id } : {}),
        ...(patch.guest_avatar !== undefined ? { guest_avatar: patch.guest_avatar } : {}),
        ...(patch.state !== undefined ? { state: patch.state } : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.winner !== undefined ? { winner: patch.winner } : {}),
        ...(patch.forfeit_by !== undefined ? { forfeit_by: patch.forfeit_by } : {}),
        ...(patch.start_announced !== undefined ? { start_announced: patch.start_announced } : {}),
        ...(patch.result_announced !== undefined ? { result_announced: patch.result_announced } : {}),
        updated_at: Date.now(),
      };
      rooms.set(code, updated);
      persistRooms();
      notifyRoom(code, updated);
      return json(updated);
    }
  }

  return json({ error: "Rota não encontrada." }, 404);
}
