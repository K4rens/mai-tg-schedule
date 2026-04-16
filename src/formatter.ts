import { Lesson } from "./types";

const TYPE_EMOJI: Record<string, string> = {
  ЛК: "📖",
  ПЗ: "✏️",
  ЛР: "🔬",
};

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

export function formatDaySchedule(
  group: string,
  date: Date,
  lessons: Lesson[],
): string {
  const dayName = DAY_NAMES[date.getDay()];
  const dateStr = `${date.getDate()} ${MONTH_NAMES[date.getMonth()]} ${date.getFullYear()}`;

  const lines: string[] = [];
  lines.push(`📚 ${group}`);
  lines.push(`📅 ${dayName}, ${dateStr}`);
  lines.push("");

  if (lessons.length === 0) {
    lines.push("🎉 Выходной! Пар нет.");
    return lines.join("\n");
  }

  lessons.forEach((lesson, idx) => {
    const typeEmoji = TYPE_EMOJI[lesson.type] ?? "📝";
    lines.push(`${idx + 1}. ${lesson.subject}`);
    lines.push(`   ${typeEmoji} ${lesson.type}`);
    lines.push(`   🕐 ${lesson.time}`);
    lines.push(`   👤 ${lesson.teacher || "Не указан"}`);
    lines.push(`   🚪 ${lesson.room || "Не указана"}`);
    lines.push("");
  });

  return lines.join("\n").trim();
}

export function formatWeekSchedule(
  group: string,
  weekStart: Date,
  weekData: Map<number, Lesson[]>,
): string {
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 6);

  const lines: string[] = [];
  lines.push(`📚 ${group}`);
  lines.push(
    `📅 Неделя: ${weekStart.getDate()} ${MONTH_NAMES[weekStart.getMonth()]} – ${weekEnd.getDate()} ${MONTH_NAMES[weekEnd.getMonth()]}`,
  );
  lines.push("");

  for (let dayOfWeek = 1; dayOfWeek <= 6; dayOfWeek++) {
    const lessons = weekData.get(dayOfWeek) ?? [];
    const dayName = DAY_NAMES[dayOfWeek];

    if (lessons.length === 0) {
      lines.push(`${dayName} — выходной`);
    } else {
      lines.push(`${dayName} (${lessons.length} пар)`);
      lessons.forEach((l) => {
        lines.push(`  • ${l.time} — ${l.subject}`);
      });
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function formatError(error: unknown): string {
  if (error instanceof Error && error.message === "GROUP_NOT_FOUND") {
    return "❌ Группа не найдена. Проверьте правильность ввода.\nПример: М3О-318Бк-21";
  }
  return "⚠️ Не удалось загрузить расписание. Попробуйте позже.";
}

export function escapeMarkdown(text: string): string {
  return text;
}
