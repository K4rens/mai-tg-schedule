import * as dotenv from "dotenv";
dotenv.config();

import { Telegraf, Markup, Context } from "telegraf";
import { getSchedule } from "./api";
import {
  formatDaySchedule,
  formatWeekSchedule,
  formatError,
} from "./formatter";
import { getUser, setUser, updateDate, getStats } from "./storage";
import { Lesson } from "./types";
const ADMIN_ID = process.env.ADMIN_ID ? Number(process.env.ADMIN_ID) : null;

const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error("Не задан BOT_TOKEN в .env файле!");
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);

/**
 * Функция для исправления опечаток в названии группы.
 * Переводит в верхний регистр, фиксит латиницу и путаницу 0/О.
 */
function normalizeGroupName(input: string): string {
  let text = input.trim().toUpperCase();

  // 1. Замена латиницы на кириллицу (самые частые в кодах МАИ)
  const latToCyr: Record<string, string> = {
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

  // 2. Исправление '0' (ноль) на 'О' (буква) в префиксе группы (например, М80 -> М8О)
  // Ищем 0 только в первой части до первого дефиса, если он стоит после факультета
  text = text.replace(/^([А-Я]\d{1,2})0-/, "$1О-");

  return text;
}

// Обновленный REGEX: теперь разрешаем 0 в префиксе, чтобы потом его исправить
const GROUP_REGEX =
  /^[А-ЯA-Z]{1,3}\d{1,2}[А-ЯA-Z0]{1,2}-\d{3}[А-ЯA-Zа-яa-z]{1,3}-\d{2}$/i;

function navKeyboard(mode: "day" | "week" = "day") {
  if (mode === "day") {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback("◀️", "prev_day"),
        Markup.button.callback("🏠", "today"),
        Markup.button.callback("▶️", "next_day"),
      ],
      [Markup.button.callback("📅 По неделям", "week")],
    ]);
  } else {
    return Markup.inlineKeyboard([
      [
        Markup.button.callback("⬅️", "prev_week"),
        Markup.button.callback("➡️", "next_week"),
      ],
      [Markup.button.callback("📅 По дням", "today")],
    ]);
  }
}

function getMondayOfWeek(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

async function sendDaySchedule(ctx: Context, userId: number): Promise<void> {
  const state = getUser(userId);
  if (!state) {
    await ctx.reply("Введите вашу группу. Напишите /start");
    return;
  }

  try {
    const lessons = await getSchedule(state.group, state.currentDate);
    const text = formatDaySchedule(state.group, state.currentDate, lessons);
    await ctx.reply(text, { parse_mode: "MarkdownV2", ...navKeyboard("day") });
  } catch (err) {
    console.error("Ошибка в sendDaySchedule:", err);
    await ctx.reply(formatError(err), { parse_mode: "MarkdownV2" });
  }
}

async function sendWeekSchedule(
  ctx: Context,
  userId: number,
  weekStart: Date,
): Promise<void> {
  const state = getUser(userId);
  if (!state) {
    await ctx.reply("Введите вашу группу. Напишите /start");
    return;
  }

  try {
    const weekData = new Map<number, Lesson[]>();
    for (let i = 0; i < 7; i++) {
      const d = new Date(weekStart);
      d.setDate(d.getDate() + i);
      const dayOfWeek = d.getDay();
      try {
        const lessons = await getSchedule(state.group, d);
        weekData.set(dayOfWeek, lessons);
      } catch {
        weekData.set(dayOfWeek, []);
      }
    }

    const text = formatWeekSchedule(state.group, weekStart, weekData);

    try {
      await ctx.editMessageText(text, {
        parse_mode: "MarkdownV2",
        ...navKeyboard("week"),
      });
    } catch {
      await ctx.reply(text, {
        parse_mode: "MarkdownV2",
        ...navKeyboard("week"),
      });
    }
  } catch (err) {
    console.error("Ошибка в sendWeekSchedule:", err);
    await ctx.reply(formatError(err), { parse_mode: "MarkdownV2" });
  }
}

bot.start(async (ctx) => {
  await ctx.reply(
    "👋 Привет! Это бот с расписанием МАИ\n\n" +
      "Напишите свою группу, чтобы начать.\n" +
      "Пример: М8О-114БВ-25",
  );
});

bot.help(async (ctx) => {
  await ctx.reply(
    "Команды бота:\n\n" +
      "/start — сменить группу\n" +
      "/today — расписание на сегодня\n" +
      "/week — расписание на неделю",
  );
});

bot.command("today", async (ctx) => {
  const userId = ctx.from.id;
  const state = getUser(userId);
  if (!state) {
    await ctx.reply("Сначала введите группу. Напишите /start");
    return;
  }
  updateDate(userId, new Date());
  await sendDaySchedule(ctx, userId);
});

bot.command("week", async (ctx) => {
  const userId = ctx.from.id;
  const state = getUser(userId);
  if (!state) {
    await ctx.reply("Сначала введите группу. Напишите /start");
    return;
  }
  const monday = getMondayOfWeek(new Date());
  await sendWeekSchedule(ctx, userId, monday);
});

// Обработка текстовых сообщений (ввод группы)
bot.on("text", async (ctx) => {
  const userId = ctx.from.id;
  const rawText = ctx.message.text.trim();

  if (rawText.startsWith("/")) return;

  // Проверка по Regex (допускаем опечатки, которые исправим ниже)
  if (!GROUP_REGEX.test(rawText)) {
    await ctx.reply(
      "Не похоже на код группы МАИ.\n\n" +
        "Пример: М8О-114БВ-25\n\n" +
        "Попробуйте ещё раз.",
    );
    return;
  }

  // Нормализуем: м80 -> М8О
  const normalizedGroup = normalizeGroupName(rawText);
  const today = new Date();
  setUser(userId, normalizedGroup, today);

  await ctx.reply(
    `✅ Группа ${normalizedGroup} сохранена\n\nЗагружаю расписание...`,
  );
  await sendDaySchedule(ctx, userId);
});

// --- Коллбэки кнопок ---
bot.action("prev_day", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;
  const newDate = new Date(state.currentDate);
  newDate.setDate(newDate.getDate() - 1);
  updateDate(userId, newDate);
  const lessons = await getSchedule(state.group, newDate);
  const text = formatDaySchedule(state.group, newDate, lessons);
  await ctx.editMessageText(text, {
    parse_mode: "MarkdownV2",
    ...navKeyboard("day"),
  });
});

bot.action("next_day", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;
  const newDate = new Date(state.currentDate);
  newDate.setDate(newDate.getDate() + 1);
  updateDate(userId, newDate);
  const lessons = await getSchedule(state.group, newDate);
  const text = formatDaySchedule(state.group, newDate, lessons);
  await ctx.editMessageText(text, {
    parse_mode: "MarkdownV2",
    ...navKeyboard("day"),
  });
});

bot.action("today", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;
  const today = new Date();
  updateDate(userId, today);
  const lessons = await getSchedule(state.group, today);
  const text = formatDaySchedule(state.group, today, lessons);
  await ctx.editMessageText(text, {
    parse_mode: "MarkdownV2",
    ...navKeyboard("day"),
  });
});

bot.action("week", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;
  const monday = getMondayOfWeek(state.currentDate);
  await sendWeekSchedule(ctx, userId, monday);
});

bot.action("prev_week", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;
  const monday = getMondayOfWeek(state.currentDate);
  monday.setDate(monday.getDate() - 7);
  updateDate(userId, monday);
  await sendWeekSchedule(ctx, userId, monday);
});

bot.action("next_week", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;
  const monday = getMondayOfWeek(state.currentDate);
  monday.setDate(monday.getDate() + 7);
  updateDate(userId, monday);
  await sendWeekSchedule(ctx, userId, monday);
});

bot.launch({ dropPendingUpdates: true });
console.log("🚀 Бот запущен!");

bot.command("stats", async (ctx) => {
  const userId = ctx.from.id;

  // Проверка: если это не ты, бот просто проигнорирует команду
  if (userId !== ADMIN_ID) {
    return;
  }

  const stats = getStats();

  await ctx.reply(
    `📊 *Статистика бота*\n\n` +
      `👤 Уникальных пользователей: *${stats.total}*`,
    { parse_mode: "MarkdownV2" },
  );
});

bot.command("stats", async (ctx) => {
  const adminId = Number(process.env.ADMIN_ID);
  if (ctx.from.id !== adminId) return;

  const { total } = getStats();
  await ctx.reply(`📊 Статистика:\n\nУникальных пользователей: ${total}`);
});

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
