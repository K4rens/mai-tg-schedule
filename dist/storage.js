"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getUser = getUser;
exports.setUser = setUser;
exports.updateDate = updateDate;
exports.deleteUser = deleteUser;
exports.incrementUserStats = incrementUserStats;
exports.getStatsList = getStatsList;
exports.updateLastStatsCounts = updateLastStatsCounts;
exports.getAllUserIds = getAllUserIds;
const supabase_js_1 = require("@supabase/supabase-js");
const supabase = (0, supabase_js_1.createClient)(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
async function getUser(userId) {
    try {
        const { data, error } = await supabase
            .from("users")
            .select("selected_group, current_date")
            .eq("user_id", userId)
            .single();
        if (error || !data || !data.selected_group)
            return undefined;
        return {
            group: data.selected_group,
            currentDate: new Date(data.current_date),
        };
    }
    catch (err) {
        console.error("Ошибка при получении юзера из БД:", err);
        return undefined;
    }
}
async function setUser(userId, group, date) {
    try {
        await supabase.from("users").upsert({
            user_id: userId,
            selected_group: group,
            current_date: date.toISOString(),
            updated_at: new Date().toISOString(),
        }, { onConflict: "user_id" });
    }
    catch (err) {
        console.error("Ошибка при сохранении юзера в БД:", err);
    }
}
async function updateDate(userId, date) {
    try {
        await supabase
            .from("users")
            .update({
            current_date: date.toISOString(),
            updated_at: new Date().toISOString(),
        })
            .eq("user_id", userId);
    }
    catch (err) {
        console.error("Ошибка при обновлении даты в БД:", err);
    }
}
async function deleteUser(userId) {
    try {
        await supabase
            .from("users")
            .update({ selected_group: null })
            .eq("user_id", userId);
    }
    catch (err) {
        console.error("Ошибка при удалении юзера:", err);
    }
}
async function incrementUserStats(userId, username, firstName) {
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
        }
        else {
            await supabase.from("users").insert({
                user_id: userId,
                username: username ?? null,
                first_name: firstName ?? "Неизвестно",
                request_count: 1,
                last_stats_count: 0,
            });
        }
    }
    catch (err) {
        console.error("Ошибка incrementUserStats:", err);
    }
}
async function getStatsList() {
    const { data, error } = await supabase
        .from("users")
        .select("user_id, username, first_name, request_count, last_stats_count")
        .order("request_count", { ascending: false });
    if (error || !data)
        return [];
    return data.map((row) => ({
        userId: row.user_id,
        username: row.username,
        firstName: row.first_name,
        count: row.request_count,
        lastCount: row.last_stats_count,
    }));
}
async function updateLastStatsCounts() {
    try {
        const { data } = await supabase.from("users").select("*");
        if (!data || data.length === 0)
            return;
        // Формируем массив для массового обновления (Bulk Upsert)
        const updates = data.map((row) => ({
            ...row,
            last_stats_count: row.request_count,
        }));
        await supabase.from("users").upsert(updates);
    }
    catch (err) {
        console.error("Ошибка updateLastStatsCounts:", err);
    }
}
async function getAllUserIds() {
    const { data, error } = await supabase.from("users").select("user_id");
    if (error || !data) {
        console.error("Ошибка получения списка пользователей:", error);
        return [];
    }
    return data.map((row) => row.user_id);
}
