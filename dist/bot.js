"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
const dotenv = __importStar(require("dotenv"));
dotenv.config();
const telegraf_1 = require("telegraf");
const api_1 = require("./api");
const formatter_1 = require("./formatter");
const storage_1 = require("./storage");
const ADMIN_ID = process.env.ADMIN_ID ? Number(process.env.ADMIN_ID) : null;
const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
    console.error("Не задан BOT_TOKEN в .env файле!");
    process.exit(1);
}
const bot = new telegraf_1.Telegraf(BOT_TOKEN);
// --- ТОТАЛЬНОЕ ЛОГИРОВАНИЕ ВСЕХ ДЕЙСТВИЙ ---
bot.use(async (ctx, next) => {
    const userName = ctx.from?.username
        ? `@${ctx.from.username}`
        : ctx.from?.first_name || "Unknown";
    const userId = ctx.from?.id;
    if (ctx.message && "text" in ctx.message) {
        console.log(`💬 [СООБЩЕНИЕ] ${userName} (${userId}): ${ctx.message.text}`);
    }
    else if (ctx.callbackQuery && "data" in ctx.callbackQuery) {
        console.log(`👆 [КНОПКА] ${userName} (${userId}) нажал: ${ctx.callbackQuery.data}`);
    }
    return next(); // Передаем запрос дальше в обработчики
});
// ------------------------------------------
bot.catch((err, ctx) => {
    console.error(`[Global Error] Ошибка в апдейте ${ctx.updateType}:`, err);
});
function normalizeGroupName(input) {
    let text = input.trim().toUpperCase();
    const latToCyr = {
        M: "М",
        O: "О",
        B: "Б",
        A: "А",
        C: "С",
        H: "Н",
        P: "Р",
        T: "Т",
        X: "Х",
        E: "Е",
        K: "К",
        Y: "У",
    };
    text = text
        .split("")
        .map((char) => latToCyr[char] || char)
        .join("");
    text = text.replace(/^М(100|10О|10|И0|ИО)-/, "МИО-");
    text = text.replace(/^([А-Я]\d{1,2})0-/, "$1О-");
    text = text.replace(/([А-Я]+)-(\d{2})$/, (match, letters, year) => {
        const level = letters[0];
        let rest = letters.slice(1).toLowerCase();
        rest = rest.replace(/в/g, "В");
        return `${level}${rest}-${year}`;
    });
    return text;
}
const GROUP_REGEX = /^[А-ЯA-Z0-9]{3,7}-\d{3}[А-ЯA-Zа-яa-z]{1,5}-\d{2}$/i;
function getActualDate() {
    const d = new Date();
    if (d.getMonth() === 7) {
        d.setMonth(8, 1);
    }
    return d;
}
function navKeyboard(mode = "day") {
    if (mode === "day") {
        return telegraf_1.Markup.inlineKeyboard([
            [
                telegraf_1.Markup.button.callback("◀️", "prev_day"),
                telegraf_1.Markup.button.callback("🏠", "today"),
                telegraf_1.Markup.button.callback("▶️", "next_day"),
            ],
            [telegraf_1.Markup.button.callback("📅 По неделям", "week")],
            [telegraf_1.Markup.button.callback("📝 Экзамены", "exams")],
        ]);
    }
    else {
        return telegraf_1.Markup.inlineKeyboard([
            [
                telegraf_1.Markup.button.callback("⬅️", "prev_week"),
                telegraf_1.Markup.button.callback("🏠", "this_week"),
                telegraf_1.Markup.button.callback("➡️", "next_week"),
            ],
            [telegraf_1.Markup.button.callback("📅 По дням", "today")],
            [telegraf_1.Markup.button.callback("📝 Экзамены", "exams")],
        ]);
    }
}
function examsKeyboard() {
    return telegraf_1.Markup.inlineKeyboard([
        [
            telegraf_1.Markup.button.callback("📅 По дням", "today"),
            telegraf_1.Markup.button.callback("📅 По неделям", "week"),
        ],
    ]);
}
function getMondayOfWeek(date) {
    const d = new Date(date);
    const day = d.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    d.setDate(d.getDate() + diff);
    d.setHours(0, 0, 0, 0);
    return d;
}
async function sendDaySchedule(ctx, userId) {
    const state = await (0, storage_1.getUser)(userId);
    if (!state) {
        await ctx.reply("Введите вашу группу. Напишите /start");
        return;
    }
    try {
        const lessons = await (0, api_1.getSchedule)(state.group, state.currentDate);
        const text = (0, formatter_1.formatDaySchedule)(state.group, state.currentDate, lessons);
        await ctx.reply(text, { parse_mode: "MarkdownV2", ...navKeyboard("day") });
    }
    catch (err) {
        await ctx.reply((0, formatter_1.formatError)(err), { parse_mode: "MarkdownV2" });
    }
}
async function sendWeekSchedule(ctx, userId, weekStart) {
    const state = await (0, storage_1.getUser)(userId);
    if (!state) {
        await ctx.reply("Введите вашу группу. Напишите /start");
        return;
    }
    try {
        const weekNum = (0, api_1.getWeekNumber)(weekStart);
        const weekMap = await (0, api_1.getWeekData)(state.group, weekNum);
        const weekData = [];
        for (let i = 0; i < 7; i++) {
            const d = new Date(weekStart);
            d.setDate(d.getDate() + i);
            const dayOfWeek = d.getDay();
            weekData.push({ date: d, lessons: weekMap.get(dayOfWeek) ?? [] });
        }
        const text = (0, formatter_1.formatWeekSchedule)(state.group, weekStart, weekData, weekNum);
        try {
            await ctx.editMessageText(text, {
                parse_mode: "MarkdownV2",
                ...navKeyboard("week"),
            });
        }
        catch {
            await ctx.reply(text, {
                parse_mode: "MarkdownV2",
                ...navKeyboard("week"),
            });
        }
    }
    catch (err) {
        await ctx.reply((0, formatter_1.formatError)(err), { parse_mode: "MarkdownV2" });
    }
}
bot.start(async (ctx) => {
    (0, storage_1.incrementUserStats)(ctx.from.id, ctx.from.username, ctx.from.first_name).catch(() => { });
    await ctx.reply("👋 Привет! Это бот с расписанием МАИ\n\nВведите свою группу\nПример: М8О-103БВ-25");
});
bot.command("stats", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID)
        return;
    const statsList = await (0, storage_1.getStatsList)();
    if (statsList.length === 0) {
        await ctx.reply("📊 Статистика пока пуста.");
        return;
    }
    const chunks = [];
    let currentChunk = `📊 Статистика\nВсего пользователей в базе: ${statsList.length}\n\n`;
    statsList.forEach((s, i) => {
        const name = s.username ? `@${s.username}` : s.firstName;
        const diff = s.count - s.lastCount;
        const badge = s.lastCount === 0 ? " (new)" : diff > 0 ? ` (+${diff})` : "";
        const line = `${i + 1}. ${name} — ${s.count} запросов${badge}\n`;
        // Если текущий кусок + новая строка превышают безопасный лимит Телеграма (~4000 символов)
        if (currentChunk.length + line.length > 4000) {
            chunks.push(currentChunk); // Сохраняем готовый кусок
            currentChunk = line; // Начинаем новый кусок
        }
        else {
            currentChunk += line;
        }
    });
    // Не забываем добавить последний кусок, если в нем что-то осталось
    if (currentChunk.length > 0) {
        chunks.push(currentChunk);
    }
    // Отправляем все собранные куски по очереди
    for (const chunk of chunks) {
        await ctx.reply(chunk);
    }
    await (0, storage_1.updateLastStatsCounts)();
});
bot.command("alert", async (ctx) => {
    if (ctx.from.id !== ADMIN_ID)
        return;
    // @ts-ignore
    const textMsg = ctx.message?.text || "";
    const message = textMsg.replace(/^\/alert\s*/, "").trim();
    if (!message) {
        return ctx.reply("❌ Напиши текст после /alert\nПример: /alert Бот обновился!");
    }
    const userIds = await (0, storage_1.getAllUserIds)();
    if (userIds.length === 0) {
        return ctx.reply("📭 Список пользователей пуст.");
    }
    await ctx.reply(`📤 Рассылаю сообщение для ${userIds.length} пользователей...`);
    let sent = 0;
    let failed = 0;
    const batchSize = 25;
    const delayMs = 1000;
    for (let i = 0; i < userIds.length; i += batchSize) {
        const batch = userIds.slice(i, i + batchSize);
        await Promise.allSettled(batch.map(async (userId) => {
            try {
                await ctx.telegram.sendMessage(userId, message);
                sent++;
            }
            catch {
                failed++;
            }
        }));
        if (i + batchSize < userIds.length) {
            await new Promise((r) => setTimeout(r, delayMs));
        }
    }
    await ctx.reply(`✅ Рассылка завершена!\n\n📤 Доставлено: ${sent}\n❌ Не доставлено: ${failed}`);
});
bot.command("today", async (ctx) => {
    (0, storage_1.incrementUserStats)(ctx.from.id, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(ctx.from.id);
    if (!state)
        return ctx.reply("Сначала введите группу.");
    const today = getActualDate();
    await (0, storage_1.updateDate)(ctx.from.id, today);
    await sendDaySchedule(ctx, ctx.from.id);
});
bot.command("week", async (ctx) => {
    (0, storage_1.incrementUserStats)(ctx.from.id, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(ctx.from.id);
    if (!state)
        return ctx.reply("Сначала введите группу.");
    const monday = getMondayOfWeek(getActualDate());
    await sendWeekSchedule(ctx, ctx.from.id, monday);
});
bot.on("text", async (ctx) => {
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    // @ts-ignore
    const rawText = (ctx.message?.text || "").trim();
    if (rawText.startsWith("/"))
        return;
    if (!GROUP_REGEX.test(rawText)) {
        await ctx.reply("Не похоже на код группы МАИ. Попробуйте еще раз.");
        return;
    }
    const normalizedGroup = normalizeGroupName(rawText);
    await (0, storage_1.setUser)(userId, normalizedGroup, getActualDate());
    (0, api_1.forceUpdateExams)(normalizedGroup).catch(() => { });
    await ctx.reply(`✅ Группа ${normalizedGroup} сохранена. Загружаю расписание...`);
    const currentWeek = (0, api_1.getWeekNumber)(getActualDate());
    (0, api_1.prefetchWeeksForGroup)(normalizedGroup, currentWeek, 1).catch(() => { });
    await sendDaySchedule(ctx, userId);
});
bot.action("prev_day", async (ctx) => {
    ctx.answerCbQuery().catch(() => { });
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(userId);
    if (!state)
        return ctx.answerCbQuery("Бот был перезапущен 🔄\nНапишите номер группы заново.", { show_alert: true }).catch(() => { });
    const newDate = new Date(state.currentDate);
    newDate.setDate(newDate.getDate() - 1);
    await (0, storage_1.updateDate)(userId, newDate);
    try {
        const lessons = await (0, api_1.getSchedule)(state.group, newDate);
        const text = (0, formatter_1.formatDaySchedule)(state.group, newDate, lessons);
        await ctx.editMessageText(text, {
            parse_mode: "MarkdownV2",
            ...navKeyboard("day"),
        });
    }
    catch (err) {
        await ctx.reply((0, formatter_1.formatError)(err), { parse_mode: "MarkdownV2" });
    }
});
bot.action("next_day", async (ctx) => {
    ctx.answerCbQuery().catch(() => { });
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(userId);
    if (!state)
        return ctx.answerCbQuery("Бот был перезапущен 🔄\nНапишите номер группы заново.", { show_alert: true }).catch(() => { });
    const newDate = new Date(state.currentDate);
    newDate.setDate(newDate.getDate() + 1);
    await (0, storage_1.updateDate)(userId, newDate);
    try {
        const lessons = await (0, api_1.getSchedule)(state.group, newDate);
        const text = (0, formatter_1.formatDaySchedule)(state.group, newDate, lessons);
        await ctx.editMessageText(text, {
            parse_mode: "MarkdownV2",
            ...navKeyboard("day"),
        });
    }
    catch (err) {
        await ctx.reply((0, formatter_1.formatError)(err), { parse_mode: "MarkdownV2" });
    }
});
bot.action("today", async (ctx) => {
    ctx.answerCbQuery().catch(() => { });
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(userId);
    if (!state)
        return ctx.answerCbQuery("Бот был перезапущен 🔄\nНапишите номер группы заново.", { show_alert: true }).catch(() => { });
    const today = getActualDate();
    await (0, storage_1.updateDate)(userId, today);
    try {
        const lessons = await (0, api_1.getSchedule)(state.group, today);
        const text = (0, formatter_1.formatDaySchedule)(state.group, today, lessons);
        await ctx.editMessageText(text, {
            parse_mode: "MarkdownV2",
            ...navKeyboard("day"),
        });
    }
    catch (err) {
        await ctx.reply((0, formatter_1.formatError)(err), { parse_mode: "MarkdownV2" });
    }
});
bot.action("week", async (ctx) => {
    ctx.answerCbQuery().catch(() => { });
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(userId);
    if (!state)
        return ctx.answerCbQuery("Бот был перезапущен 🔄\nНапишите номер группы заново.", { show_alert: true }).catch(() => { });
    await sendWeekSchedule(ctx, userId, getMondayOfWeek(state.currentDate));
});
bot.action("prev_week", async (ctx) => {
    ctx.answerCbQuery().catch(() => { });
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(userId);
    if (!state)
        return ctx.answerCbQuery("Бот был перезапущен 🔄\nНапишите номер группы заново.", { show_alert: true }).catch(() => { });
    const monday = getMondayOfWeek(state.currentDate);
    monday.setDate(monday.getDate() - 7);
    await (0, storage_1.updateDate)(userId, monday);
    await sendWeekSchedule(ctx, userId, monday);
});
bot.action("next_week", async (ctx) => {
    ctx.answerCbQuery().catch(() => { });
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(userId);
    if (!state)
        return ctx.answerCbQuery("Бот был перезапущен 🔄\nНапишите номер группы заново.", { show_alert: true }).catch(() => { });
    const monday = getMondayOfWeek(state.currentDate);
    monday.setDate(monday.getDate() + 7);
    await (0, storage_1.updateDate)(userId, monday);
    await sendWeekSchedule(ctx, userId, monday);
});
bot.action("this_week", async (ctx) => {
    ctx.answerCbQuery().catch(() => { });
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(userId);
    if (!state)
        return ctx.answerCbQuery("Бот был перезапущен 🔄\nНапишите номер группы заново.", { show_alert: true }).catch(() => { });
    const today = getActualDate();
    await (0, storage_1.updateDate)(userId, today);
    await sendWeekSchedule(ctx, userId, getMondayOfWeek(today));
});
bot.action("exams", async (ctx) => {
    ctx.answerCbQuery().catch(() => { });
    const userId = ctx.from.id;
    (0, storage_1.incrementUserStats)(userId, ctx.from.username, ctx.from.first_name).catch(() => { });
    const state = await (0, storage_1.getUser)(userId);
    if (!state)
        return ctx.reply("Сначала введите группу.");
    try {
        await ctx.editMessageText("⏳ Загружаю расписание сессии...");
    }
    catch { }
    try {
        const exams = await (0, api_1.getExamSchedule)(state.group);
        const text = (0, formatter_1.formatExamsSchedule)(state.group, exams);
        try {
            await ctx.editMessageText(text, {
                parse_mode: "MarkdownV2",
                ...examsKeyboard(),
            });
        }
        catch {
            await ctx.reply(text, {
                parse_mode: "MarkdownV2",
                ...examsKeyboard(),
            });
        }
    }
    catch (err) {
        const errText = (0, formatter_1.formatError)(err);
        try {
            await ctx.editMessageText(errText, {
                parse_mode: "MarkdownV2",
                ...examsKeyboard(),
            });
        }
        catch {
            await ctx.reply(errText, {
                parse_mode: "MarkdownV2",
                ...examsKeyboard(),
            });
        }
    }
});
bot.launch({ dropPendingUpdates: true });
console.log("🚀 Бот запущен!!");
process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
