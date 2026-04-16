import * as dotenv from "dotenv";
dotenv.config();

import { Telegraf, Markup, Context } from "telegraf";
import { getSchedule } from "./api";
import {
  formatDaySchedule,
  formatWeekSchedule,
  formatError,
  escapeMarkdown,
} from "./formatter";
import { getUser, setUser, updateDate } from "./storage";
import type { Lesson } from "./types.ts";


const BOT_TOKEN = process.env.BOT_TOKEN;
if (!BOT_TOKEN) {
  console.error("❌ Не задан BOT_TOKEN в .env файле");
  process.exit(1);
}

const bot = new Telegraf(BOT_TOKEN);
// Логируем все входящие сообщения
bot.use(async (ctx, next) => {
  console.log('Получено обновление:', JSON.stringify(ctx.update, null, 2));
  return next();
});

function navKeyboard() {
  return Markup.inlineKeyboard([
    [
      Markup.button.callback("⬅️ Пред. день", "prev_day"),
      Markup.button.callback("🏠 Сегодня", "today"),
      Markup.button.callback("➡️ След. день", "next_day"),
    ],
    [
      Markup.button.callback("📅 Вся неделя", "week"),
      Markup.button.callback("🔄 Сменить группу", "change_group"),
    ],
  ]);
}


async function sendDaySchedule(ctx: Context, userId: number): Promise<void> {
  const state = getUser(userId);
  if (!state) {
    await ctx.reply("Запустите бота командой /start");
    return;
  }

  try {
    const lessons = await getSchedule(state.group, state.currentDate);
    const text = formatDaySchedule(state.group, state.currentDate, lessons);
    await ctx.reply(text, { parse_mode: "MarkdownV2", ...navKeyboard() });
  } catch (err) {
    await ctx.reply(formatError(err), { parse_mode: "MarkdownV2" });
  }
}


async function sendWeekSchedule(ctx: Context, userId: number): Promise<void> {
  const state = getUser(userId);
  if (!state) {
    await ctx.reply("Запустите бота командой /start");
    return;
  }

  try {
    await ctx.reply("⏳ Загружаю расписание на неделю...");

    const current = state.currentDate;
    const day = current.getDay();
    const diff = day === 0 ? -6 : 1 - day;
    const monday = new Date(current);
    monday.setDate(monday.getDate() + diff);

    const weekData = new Map<number, Lesson[]>();
    for (let i = 0; i < 6; i++) {
      const d = new Date(monday);
      d.setDate(d.getDate() + i);
      const dayOfWeek = d.getDay(); // 1=Пн ... 6=Сб
      try {
        const lessons = await getSchedule(state.group, d);
        weekData.set(dayOfWeek, lessons);
      } catch {
        weekData.set(dayOfWeek, []);
      }
    }

    const text = formatWeekSchedule(state.group, monday, weekData);
    await ctx.reply(text, { parse_mode: "MarkdownV2", ...navKeyboard() });
  } catch (err) {
    await ctx.reply(formatError(err), { parse_mode: "MarkdownV2" });
  }
}

bot.start(async (ctx) => {
  await ctx.reply(
    "👋 Привет! Я покажу расписание студента МАИ.\n\n" +
      "Напишите свою группу, чтобы начать.\n" +
      "Пример: М3О-318Бк-21",
  );
});

bot.help(async (ctx) => {
  await ctx.reply(
    "*Команды бота:*\n\n" +
      "/start — начать / сменить группу\n" +
      "/today — расписание на сегодня\n" +
      "/week — расписание на неделю\n\n" +
      "*Навигация:*\n" +
      "Используйте кнопки ⬅️ ➡️ 🏠 под сообщениями с расписанием",
    { parse_mode: "MarkdownV2" },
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
  await sendWeekSchedule(ctx, userId);
});

bot.action("prev_day", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;

  const newDate = new Date(state.currentDate);
  newDate.setDate(newDate.getDate() - 1);
  updateDate(userId, newDate);

  try {
    const lessons = await getSchedule(state.group, newDate);
    const text = formatDaySchedule(state.group, newDate, lessons);
    await ctx.editMessageText(text, {
      parse_mode: "MarkdownV2",
      ...navKeyboard(),
    });
  } catch (err) {
    await ctx.editMessageText(formatError(err), {
      parse_mode: "MarkdownV2",
      ...navKeyboard(),
    });
  }
});

bot.action("next_day", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;

  const newDate = new Date(state.currentDate);
  newDate.setDate(newDate.getDate() + 1);
  updateDate(userId, newDate);

  try {
    const lessons = await getSchedule(state.group, newDate);
    const text = formatDaySchedule(state.group, newDate, lessons);
    await ctx.editMessageText(text, {
      parse_mode: "MarkdownV2",
      ...navKeyboard(),
    });
  } catch (err) {
    await ctx.editMessageText(formatError(err), {
      parse_mode: "MarkdownV2",
      ...navKeyboard(),
    });
  }
});


bot.action("today", async (ctx) => {
  await ctx.answerCbQuery();
  const userId = ctx.from!.id;
  const state = getUser(userId);
  if (!state) return;

  const today = new Date();
  updateDate(userId, today);

  try {
    const lessons = await getSchedule(state.group, today);
    const text = formatDaySchedule(state.group, today, lessons);
    await ctx.editMessageText(text, {
      parse_mode: "MarkdownV2",
      ...navKeyboard(),
    });
  } catch (err) {
    await ctx.editMessageText(formatError(err), {
      parse_mode: "MarkdownV2",
      ...navKeyboard(),
    });
  }
});

bot.action("week", async (ctx) => {
  await ctx.answerCbQuery("Загружаю неделю...");
  const userId = ctx.from!.id;
  await sendWeekSchedule(ctx, userId);
});


bot.action("change_group", async (ctx) => {
  await ctx.answerCbQuery();
  await ctx.reply("✏️ Введите новую группу:\nПример: М3О-318Бк-21");
});



const GROUP_REGEX =
  /^[А-ЯA-Z]{1,3}\d{1,2}[А-ЯA-Z]{1,2}-\d{3}[А-ЯA-Zа-яa-z]{1,3}-\d{2}$/i;

bot.on("text", async (ctx) => {
  const userId = ctx.from.id;
  const text = ctx.message.text.trim();

  if (text.startsWith("/")) return;

  if (!GROUP_REGEX.test(text)) {
    await ctx.reply(
      "❓ Не похоже на код группы МАИ\\.\n\n" +
        "Пример правильного формата: `М3О\\-318Бк\\-21`\n\n" +
        "Попробуйте ещё раз или напишите /help",
      { parse_mode: "MarkdownV2" },
    );
    return;
  }

  const today = new Date();
  setUser(userId, text, today);

  await ctx.reply(
    `✅ Супер! Группа *${escapeMarkdown(text)}* сохранена\\!\n\nЗагружаю расписание на сегодня\\.\\.\\.`,
    { parse_mode: "MarkdownV2" },
  );

  await sendDaySchedule(ctx, userId);
});

bot.launch({
  dropPendingUpdates: true, 
});

console.log("Бот запущен!");
console.log(
  `📋 Режим: ${process.env.USE_MOCK === "true" ? "MOCK (тестовый, моки)" : "REAL (парсинг МАИ)"}`,
);

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));
