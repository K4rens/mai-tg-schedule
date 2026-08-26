import { createClient } from "@supabase/supabase-js";
import { UserState } from "./types";

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
);

interface CacheEntry {
  state: UserState;
  timestamp: number;
}

// Возвращаем быструю память для сессий (намного надежнее и быстрее БД)
const store = new Map<number, CacheEntry>();
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// Очистка старых сессий каждый час (защита от утечки памяти)
setInterval(
  () => {
    const now = Date.now();
    for (const [key, val] of store.entries()) {
      if (now - val.timestamp > CACHE_TTL_MS) {
        store.delete(key);
      }
    }
  },
  60 * 60 * 1000,
);

export function getUser(userId: number): UserState | undefined {
  const entry = store.get(userId);
  if (entry) {
    entry.timestamp = Date.now();
    return entry.state;
  }
  return undefined;
}

export function setUser(userId: number, group: string, date: Date): void {
  store.set(userId, {
    state: { group, currentDate: new Date(date) },
    timestamp: Date.now(),
  });
}

export function updateDate(userId: number, date: Date): void {
  const entry = store.get(userId);
  if (entry) {
    entry.state.currentDate = new Date(date);
    entry.timestamp = Date.now();
  }
}

export function deleteUser(userId: number): void {
  store.delete(userId);
}

// Статистика всё еще хранится в БД
export async function incrementUserStats(
  userId: number,
  username?: string,
  firstName?: string,
): Promise<void> {
  try {
    const { data: existing } = await supabase
      .from("users")
      .select("request_count")
      .eq("user_id", userId)
      .single();

    if (existing) {
      await supabase
        .from("users")
        .update({
          username: username ?? null,
          first_name: firstName ?? "Неизвестно",
          request_count: existing.request_count + 1,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
    } else {
      await supabase.from("users").insert({
        user_id: userId,
        username: username ?? null,
        first_name: firstName ?? "Неизвестно",
        request_count: 1,
        last_stats_count: 0,
      });
    }
  } catch (err) {
    console.error("Ошибка incrementUserStats:", err);
  }
}

export async function getStatsList(): Promise<
  {
    userId: number;
    username?: string;
    firstName: string;
    count: number;
    lastCount: number;
  }[]
> {
  const { data, error } = await supabase
    .from("users")
    .select("user_id, username, first_name, request_count, last_stats_count")
    .order("request_count", { ascending: false });

  if (error || !data) return [];

  return data.map((row) => ({
    userId: row.user_id,
    username: row.username,
    firstName: row.first_name,
    count: row.request_count,
    lastCount: row.last_stats_count,
  }));
}

export async function updateLastStatsCounts(): Promise<void> {
  try {
    const { data } = await supabase.from("users").select("*");
    if (!data || data.length === 0) return;

    const updates = data.map((row) => ({
      ...row,
      last_stats_count: row.request_count,
    }));

    await supabase.from("users").upsert(updates);
  } catch (err) {
    console.error("Ошибка updateLastStatsCounts:", err);
  }
}

export async function getAllUserIds(): Promise<number[]> {
  const { data, error } = await supabase.from("users").select("user_id");

  if (error || !data) {
    console.error("Ошибка получения списка пользователей:", error);
    return [];
  }

  return data.map((row) => row.user_id);
}
