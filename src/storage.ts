import { createClient } from "@supabase/supabase-js";
import { UserState } from "./types";

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
);

export async function getUser(userId: number): Promise<UserState | undefined> {
  try {
    const { data, error } = await supabase
      .from("users")
      .select("selected_group, current_date")
      .eq("user_id", userId)
      .single();

    if (error || !data || !data.selected_group) return undefined;

    return {
      group: data.selected_group,
      currentDate: new Date(data.current_date),
    };
  } catch (err) {
    console.error("Ошибка при получении юзера из БД:", err);
    return undefined;
  }
}

export async function setUser(
  userId: number,
  group: string,
  date: Date,
): Promise<void> {
  try {
    await supabase.from("users").upsert(
      {
        user_id: userId,
        selected_group: group,
        current_date: date.toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
  } catch (err) {
    console.error("Ошибка при сохранении юзера в БД:", err);
  }
}

export async function updateDate(userId: number, date: Date): Promise<void> {
  try {
    await supabase
      .from("users")
      .update({
        current_date: date.toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("user_id", userId);
  } catch (err) {
    console.error("Ошибка при обновлении даты в БД:", err);
  }
}

export async function deleteUser(userId: number): Promise<void> {
  try {
    await supabase
      .from("users")
      .update({ selected_group: null })
      .eq("user_id", userId);
  } catch (err) {
    console.error("Ошибка при удалении юзера:", err);
  }
}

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

    // Формируем массив для массового обновления (Bulk Upsert)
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
