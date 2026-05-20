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
const store = new Map();
function getUser(userId) {
    return store.get(userId);
}
function setUser(userId, group, date) {
    store.set(userId, { group, currentDate: new Date(date) });
}
function updateDate(userId, date) {
    const state = store.get(userId);
    if (state)
        state.currentDate = new Date(date);
}
function deleteUser(userId) {
    store.delete(userId);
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
        const { data } = await supabase
            .from("users")
            .select("user_id, request_count");
        if (!data)
            return;
        for (const row of data) {
            await supabase
                .from("users")
                .update({ last_stats_count: row.request_count })
                .eq("user_id", row.user_id);
        }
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
