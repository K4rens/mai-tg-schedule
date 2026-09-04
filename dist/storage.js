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
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
setInterval(() => {
    const now = Date.now();
    for (const [key, val] of store.entries()) {
        if (now - val.timestamp > CACHE_TTL_MS) {
            store.delete(key);
        }
    }
}, 60 * 60 * 1000);
function getActualDate() {
    const d = new Date();
    if (d.getMonth() === 7)
        d.setMonth(8, 1);
    return d;
}
async function getUser(userId) {
    const entry = store.get(userId);
    if (entry) {
        entry.timestamp = Date.now();
        return entry.state;
    }
    // ФИКС: Восстанавливаем из БД
    try {
        const { data } = await supabase
            .from("users")
            .select("selected_group")
            .eq("user_id", userId)
            .single();
        if (data && data.selected_group) {
            const state = { group: data.selected_group, currentDate: getActualDate() };
            store.set(userId, { state, timestamp: Date.now() });
            return state;
        }
    }
    catch (err) { }
    return undefined;
}
async function setUser(userId, group, date) {
    store.set(userId, {
        state: { group, currentDate: new Date(date) },
        timestamp: Date.now(),
    });
    try {
        // Проверяем, существует ли уже юзер в БД
        const { data } = await supabase
            .from("users")
            .select("user_id")
            .eq("user_id", userId)
            .single();
        if (data) {
            // Если есть — просто обновляем его группу
            await supabase
                .from("users")
                .update({ selected_group: group })
                .eq("user_id", userId);
        }
        else {
            // Если нет — создаем его с нуля сразу с группой
            await supabase.from("users").insert({
                user_id: userId,
                selected_group: group,
                request_count: 1,
                last_stats_count: 0,
            });
        }
    }
    catch (err) {
        console.error("Ошибка сохранения группы в БД:", err);
    }
}
async function updateDate(userId, date) {
    const entry = store.get(userId);
    if (entry) {
        entry.state.currentDate = new Date(date);
        entry.timestamp = Date.now();
    }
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
    catch (err) { }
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
        const updates = data.map((row) => ({ ...row, last_stats_count: row.request_count }));
        await supabase.from("users").upsert(updates);
    }
    catch (err) { }
}
async function getAllUserIds() {
    const { data, error } = await supabase.from("users").select("user_id");
    if (error || !data)
        return [];
    return data.map((row) => row.user_id);
}
