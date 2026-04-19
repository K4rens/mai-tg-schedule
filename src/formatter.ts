import { Lesson } from "./types";

const DAY_NAMES_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

// Функция экранирования для Telegram MarkdownV2
export function escapeMarkdown(text: string): string {
  if (!text) return "";
  return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

// Удобный алиас для внутреннего использования
const escape = escapeMarkdown;

// Функция для формирования единого оранжевого блока (цитаты) на один день
function formatDayBlock(date: Date, lessons: Lesson[]): string {
  const day = DAY_NAMES_SHORT[date.getDay()];
  const d = String(date.getDate()).padStart(2, "0");
  const m = String(date.getMonth() + 1).padStart(2, "0");

  // Экранируем текст даты, а затем оборачиваем в * для жирного шрифта
  const dateStr = escape(`${day} ~ ${d}.${m}`);

  const lines: string[] = [];
  // Первая строка блока — жирная дата
  lines.push(`>*${dateStr}*`);

  if (lessons.length === 0) {
    lines.push(`>Выходной`);
    return lines.join("\n");
  }

  lessons.forEach((lesson, index) => {
    // Убираем переносы строк (\n), заменяя их на пробелы,
    // и схлопываем множественные пробелы в один на всякий случай
    const cleanSubject = lesson.subject
      .replace(/\n/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    lines.push(`>${escape(cleanSubject)}`);

    // Преподаватель (только если есть)
    if (lesson.teacher && lesson.teacher.trim() !== "") {
      const cleanTeacher = lesson.teacher
        .replace(/\n/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      lines.push(`>${escape(cleanTeacher)}`);
    }

    // Время, тип и аудитория на одной строке
    const timeLine =
      `${lesson.time}  ${lesson.type || ""}  ${lesson.room || ""}`.trim();
    lines.push(`>${escape(timeLine)}`);

    // Пустая строка (внутри цитаты) между предметами, если это не последний предмет
    if (index < lessons.length - 1) {
      lines.push(`>`);
    }
  });
  return lines.join("\n");
}

export function formatDaySchedule(
  group: string,
  date: Date,
  lessons: Lesson[],
): string {
  const lines: string[] = [];

  lines.push(escape(`📚 ${group}`));
  lines.push("");
  lines.push(formatDayBlock(date, lessons));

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

    // Добавляем блок дня
    lines.push(formatDayBlock(date, lessons));
    // Пустая строка вне цитаты, чтобы визуально отделить дни друг от друга
    lines.push('');
  }

  return lines.join("\n").trim();
}

export function formatError(error: unknown): string {
  if (error instanceof Error && error.message === "GROUP_NOT_FOUND") {
    return "❌ Группа не найдена\\. Проверьте правильность ввода\\.\nПример: М3О\\-318Бк\\-21";
  }
  return "⚠️ Не удалось загрузить расписание\\. Попробуйте позже\\.";
}
