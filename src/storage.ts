import { createClient } from "@supabase/supabase-js";
import { UserState } from "./types";

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
);

// In-memory стейт пользователей (группа + текущая дата)
const store = new Map<number, UserState>();

export function getUser(userId: number): UserState | undefined {
  return store.get(userId);
}

export function setUser(userId: number, group: string, date: Date): void {
  store.set(userId, { group, currentDate: new Date(date) });
}

export function updateDate(userId: number, date: Date): void {
  const state = store.get(userId);
  if (state) state.currentDate = new Date(date);
}

export function deleteUser(userId: number): void {
  store.delete(userId);
}

// Увеличиваем счётчик запросов в Supabase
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

// Получаем список для /stats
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

// Обновляем last_stats_count после вывода /stats
export async function updateLastStatsCounts(): Promise<void> {
  try {
    const { data } = await supabase
      .from("users")
      .select("user_id, request_count");

    if (!data) return;

    for (const row of data) {
      await supabase
        .from("users")
        .update({ last_stats_count: row.request_count })
        .eq("user_id", row.user_id);
    }
  } catch (err) {
    console.error("Ошибка updateLastStatsCounts:", err);
  }
}
