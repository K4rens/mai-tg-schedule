import { Lesson } from "./types";

const DAY_NAMES_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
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

function formatDate(date: Date): string {
  const day = DAY_NAMES_SHORT[date.getDay()];
  const d = date.getDate();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${day} ~ ${d}.${m}`;
}

export function formatDaySchedule(
  group: string,
  date: Date,
  lessons: Lesson[],
): string {
  const lines: string[] = [];

  lines.push(`📚 ${group}`);
  lines.push(`${formatDate(date)}`);
  lines.push("");

  if (lessons.length === 0) {
    lines.push("Выходной");
    return lines.join("\n");
  }

  lessons.forEach((lesson) => {
    lines.push(lesson.subject);
    lines.push(`${lesson.teacher}`);
    lines.push(`${lesson.time}  ${lesson.type}  ${lesson.room}`);
    lines.push("");
  });

  return lines.join("\n").trim();
}

export function formatWeekSchedule(
  group: string,
  weekStart: Date,
  weekData: Map<number, Lesson[]>,
): string {
  const lines: string[] = [];

  lines.push(`📚 ${group}`);
  lines.push("");

  // Пн=1 ... Вс=0, показываем Пн–Вс
  const order = [1, 2, 3, 4, 5, 6, 0];

  for (const dayOfWeek of order) {
    const date = new Date(weekStart);
    const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    date.setDate(weekStart.getDate() + diff);

    const lessons = weekData.get(dayOfWeek) ?? [];
    const dateStr = formatDate(date);

    lines.push(`${dateStr}`);

    if (lessons.length === 0) {
      lines.push("Выходной");
    } else {
      lessons.forEach((lesson) => {
        lines.push("");
        lines.push(lesson.subject);
        lines.push(`${lesson.teacher}`);
        lines.push(`${lesson.time}  ${lesson.type}  ${lesson.room}`);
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
