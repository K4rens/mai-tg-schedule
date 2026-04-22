import * as dotenv from "dotenv";
dotenv.config();

import { Telegraf, Markup, Context } from "telegraf";
import { getSchedule } from "./api";
import {
  formatDaySchedule,
  formatWeekSchedule,
  formatError,
} from "./formatter";
import {
  getUser,
  setUser,
  updateDate,
  getAdminStats,
  trackInteraction,
} from "./storage";

const ADMIN_ID = process.env.ADMIN_ID ? Number(process.env.ADMIN_ID) : null;
const BOT_TOKEN = process.env.BOT_TOKEN;

if (!BOT_TOKEN) {
  console.error("Критическая ошибка: BOT_TOKEN не найден в .env");
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

// Хелпер для быстрого логирования действий
const track = (ctx: Context) => {
  if (ctx.from) trackInteraction(ctx.from.id, ctx.from.username);
};

// --- Команды ---

bot.start(async (ctx) => {
  track(ctx);
  await ctx.reply(
    "👋 Привет! Это бот с расписанием МАИ.\n\nНапиши свою группу (например: М8О-114Б-25).",
  );
});

bot.command("stats", async (ctx) => {
  // Только ты можешь смотреть статистику
  if (ctx.from.id !== ADMIN_ID) return;

  const users = getAdminStats();
  if (users.length === 0) return ctx.reply("Пока никто не заходил.");

  let msg = `📊 *Лог активности (клики и сообщения):*\n\n`;
  users.forEach((u, i) => {
    msg += `${i + 1}. ${u.name} — *${u.count}*\n`;
  });

  await ctx.reply(msg, { parse_mode: "Markdown" });
});

bot.command("today", async (ctx) => {
  track(ctx);
  const state = getUser(ctx.from.id);
  if (!state || !state.group)
    return ctx.reply("Сначала введи группу через /start");
  updateDate(ctx.from.id, new Date());
  await sendDaySchedule(ctx, ctx.from.id);
});

// Слушаем все нажатия кнопок (callback_query), чтобы обновлять статистику
bot.on("callback_query", async (ctx, next) => {
  track(ctx);
  return next();
});

// Обработка текстовых сообщений (ввод группы)
bot.on("text", async (ctx) => {
  if (ctx.message.text.startsWith("/")) return;
  track(ctx);

  const rawText = ctx.message.text.trim();
  const GROUP_REGEX =
    /^[А-ЯA-Z]{1,3}\d{1,2}[А-ЯA-Z0]{1,2}-\d{3}[А-ЯA-Zа-яa-z]{1,3}-\d{2}$/i;

  if (!GROUP_REGEX.test(rawText)) {
    return ctx.reply("Не похоже на номер группы МАИ. Попробуй еще раз.");
  }

  // Нормализация (м80 -> М8О)
  const normalized = rawText.toUpperCase().replace("0-", "О-");
  setUser(ctx.from.id, normalized, new Date(), ctx.from.username);

  await ctx.reply(`✅ Группа ${normalized} сохранена.`);
  await sendDaySchedule(ctx, ctx.from.id);
});

// --- Вспомогательные функции ---

async function sendDaySchedule(ctx: Context, userId: number) {
  const state = getUser(userId);
  if (!state) return;
  try {
    const lessons = await getSchedule(state.group, state.currentDate);
    const text = formatDaySchedule(state.group, state.currentDate, lessons);
    await ctx.reply(text, {
      parse_mode: "MarkdownV2",
      ...Markup.inlineKeyboard([
        [Markup.button.callback("🏠 Сегодня", "today")],
      ]),
    });
  } catch (err) {
    await ctx.reply("Не удалось загрузить расписание. Проверь сайт МАИ.");
  }
}

bot.launch({ dropPendingUpdates: true });
console.log("🚀 Бот запущен и готов к работе!");

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
