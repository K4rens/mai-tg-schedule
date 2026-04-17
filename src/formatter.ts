import { Lesson } from "./types";

const DAY_NAMES_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

function formatDate(date: Date): string {
  const day = DAY_NAMES_SHORT[date.getDay()];
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");
  return `${day} ~ ${d}\\.${m}`;
}

function escape(text: string): string {
  if (!text) return "";
  return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

function formatLessons(lessons: Lesson[]): string {
  if (lessons.length === 0) {
    return ">Выходной";
  }

  return lessons
    .map((lesson) => {
      const time = escape(lesson.time);
      const type = escape(lesson.type);
      const room = escape(lesson.room);
      const subject = escape(lesson.subject);
      const teacher = escape(lesson.teacher);

      return [`>${subject}`, `>${teacher}`, `>${time}  ${type}  ${room}`].join(
        "\n",
      );
    })
    .join("\n>\n");
}

export function formatDaySchedule(
  group: string,
  date: Date,
  lessons: Lesson[],
): string {
  const lines: string[] = [];

  lines.push(escape(`📚 ${group}`));
  lines.push("");
  lines.push(
    escape(
      `📅 ${DAY_NAMES_SHORT[date.getDay()]} ~ ${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}`,
    ),
  );
  lines.push("");
  lines.push(formatLessons(lessons));

  return lines.join("\n");
}

export function formatWeekSchedule(
  group: string,
  weekStart: Date,
  weekData: Map<number, Lesson[]>,
): string {
  const lines: string[] = [];

  lines.push(escape(`📚 ${group}`));
  lines.push("");

  const order = [1, 2, 3, 4, 5, 6, 0];

  for (const dayOfWeek of order) {
    const date = new Date(weekStart);
    const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    date.setDate(weekStart.getDate() + diff);

    const lessons = weekData.get(dayOfWeek) ?? [];
    const dayStr = escape(
      `📅 ${DAY_NAMES_SHORT[date.getDay()]} ~ ${String(date.getDate()).padStart(2, "0")}.${String(date.getMonth() + 1).padStart(2, "0")}`,
    );

    lines.push(dayStr);
    lines.push(formatLessons(lessons));
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function formatError(error: unknown): string {
  if (error instanceof Error && error.message === "GROUP_NOT_FOUND") {
    return "❌ Группа не найдена\\. Проверьте правильность ввода\\.\nПример: М3О\\-318Бк\\-21";
  }
  return "⚠️ Не удалось загрузить расписание\\. Попробуйте позже\\.";
}

export function escapeMarkdown(text: string): string {
  if (!text) return "";
  return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}
