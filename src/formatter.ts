import { Lesson } from "./types.ts";

// Эмодзи для типов занятий
const TYPE_EMOJI: Record<string, string> = {
  ЛК: "📖", // Лекция
  ПЗ: "✏️", // Практика
  ЛР: "🔬", // Лабораторная
};

// Названия дней недели
const DAY_NAMES = [
  "Воскресенье",
  "Понедельник",
  "Вторник",
  "Среда",
  "Четверг",
  "Пятница",
  "Суббота",
];
const MONTH_NAMES = [
  "января",
  "февраля",
  "марта",
  "апреля",
  "мая",
  "июня",
  "июля",
  "августа",
  "сентября",
  "октября",
  "ноября",
  "декабря",
];

/**
 * Форматирует расписание одного дня в Markdown-текст для Telegram.
 * @param group    Код группы
 * @param date     Дата
 * @param lessons  Массив пар (может быть пустым)
 */
export function formatDaySchedule(
  group: string,
  date: Date,
  lessons: Lesson[],
): string {
  const dayName = DAY_NAMES[date.getDay()];
  const dateStr = `${date.getDate()} ${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;

  const lines: string[] = [];

  // Заголовок
  lines.push(`📚 *${escapeMarkdown(group)}*`);
  lines.push(`📅 ${dayName}, ${dateStr}`);
  lines.push("");

  if (lessons.length === 0) {
    lines.push("🎉 Выходной! Пар нет.");
    return lines.join("\n");
  }

  // Список пар
  lessons.forEach((lesson, idx) => {
    const typeEmoji = TYPE_EMOJI[lesson.type] ?? "📝";
    const typeLabel = lesson.type ? ` (${lesson.type})` : "";

    lines.push(`*${idx + 1}. ${escapeMarkdown(lesson.subject)}*`);
    lines.push(`   ${typeEmoji}${typeLabel}`);
    lines.push(`   🕐 ${escapeMarkdown(lesson.time)}`);
    lines.push(
      `   👤 ${escapeMarkdown(lesson.teacher || "Преподаватель не указан")}`,
    );
    lines.push(
      `   🚪 ${escapeMarkdown(lesson.room || "Аудитория не указана")}`,
    );
    lines.push("");
  });

  return lines.join("\n").trim();
}

/**
 * Форматирует расписание на неделю.
 * @param group        Код группы
 * @param weekStart    Понедельник недели
 * @param weekData     Map<день_недели (0-6), массив пар>
 */
export function formatWeekSchedule(
  group: string,
  weekStart: Date,
  weekData: Map<number, Lesson[]>,
): string {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  const lines: string[] = [];
  lines.push(`📚 *${escapeMarkdown(group)}*`);
  lines.push(
    `📅 Неделя: ${weekStart.getDate()} ${MONTH_NAMES[weekStart.getMonth()]} – ` +
      `${weekEnd.getDate()} ${MONTH_NAMES[weekEnd.getMonth()]}`,
  );
  lines.push("");

  // Пн–Сб (1–6)
  for (let dayOfWeek = 1; dayOfWeek <= 6; dayOfWeek++) {
    const lessons = weekData.get(dayOfWeek) ?? [];
    const dayName = DAY_NAMES[dayOfWeek];

    if (lessons.length === 0) {
      lines.push(`*${dayName}* — выходной`);
    } else {
      lines.push(
        `*${dayName}* (${lessons.length} пар${pluralPairs(lessons.length)})`,
      );
      lessons.forEach((l) => {
        lines.push(
          `  • ${escapeMarkdown(l.time)} — ${escapeMarkdown(l.subject)}`,
        );
      });
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

/** Форматирует сообщение об ошибке */
export function formatError(error: unknown): string {
  if (error instanceof Error) {
    if (error.message === "GROUP_NOT_FOUND") {
      return (
        "❌ *Группа не найдена*\n\n" +
        "Проверьте правильность ввода\\. Пример: `М3О\\-318Бк\\-21`\n\n" +
        "Введите группу ещё раз:"
      );
    }
  }
  return "⚠️ Не удалось загрузить расписание\\. Попробуйте позже\\.";
}

// -------------------------------------------------------
// Утилиты
// -------------------------------------------------------

/** Экранирует спецсимволы Markdown V2 для Telegram */
export function escapeMarkdown(text: string): string {
  return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

/** Склонение слова "пар" */
function pluralPairs(n: number): string {
  if (n % 10 === 1 && n % 100 !== 11) return "а";
  if ([2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)) return "ы";
  return "";
}
