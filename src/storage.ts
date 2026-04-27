import { supabase } from "./supabase";
import { UserState } from "./types";

export async function getUser(userId: number): Promise<UserState | undefined> {
  const { data, error } = await supabase
    .from("users")
    .select('"group", "current_date"')
    .eq("user_id", userId)
    .single();

  if (error || !data || !data.group) return undefined;

  return {
    group: data.group,
    currentDate: new Date(data.current_date),
  };
}

export async function setUser(
  userId: number,
  group: string,
  date: Date,
): Promise<void> {
  await supabase.from("users").upsert(
    {
      user_id: userId,
      group: group,
      current_date: date.toISOString(),
      last_active: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
}

export async function updateDate(userId: number, date: Date): Promise<void> {
  await supabase
    .from("users")
    .update({
      current_date: date.toISOString(),
      last_active: new Date().toISOString(),
    })
    .eq("user_id", userId);
}

export async function incrementUserStats(
  userId: number,
  username?: string,
  firstName?: string,
): Promise<void> {
  const safeUsername = username?.trim() || "";
  const safeFirstName = firstName?.trim() || "Пользователь";

  const { data: existing } = await supabase
    .from("users")
    .select("total_requests")
    .eq("user_id", userId)
    .single();

  const newCount = (existing?.total_requests || 0) + 1;

  await supabase.from("users").upsert(
    {
      user_id: userId,
      username: safeUsername,
      first_name: safeFirstName,
      total_requests: newCount,
      last_active: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
}

export async function getStatsList() {
  const { data: users, error } = await supabase
    .from("users")
    .select("username, first_name, total_requests, prev_requests, is_new")
    .gt("total_requests", 0)
    .order("total_requests", { ascending: false });

  if (error || !users) return [];

  const result = users.map((u) => {
    const delta = u.total_requests - u.prev_requests;
    const label = u.is_new ? "(new)" : `(+${delta})`;
    return {
      name: u.username ? `@${u.username}` : u.first_name || "Unknown",
      total: u.total_requests,
      deltaLabel: label,
    };
  });

  // Сбрасываем дельту в базе после вызова /stats
  await supabase.rpc("reset_stats_delta");

  return result;
}
