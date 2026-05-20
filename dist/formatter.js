"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.escapeMarkdown = escapeMarkdown;
exports.formatDaySchedule = formatDaySchedule;
exports.formatWeekSchedule = formatWeekSchedule;
exports.formatError = formatError;
const DAY_NAMES_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
function escapeMarkdown(text) {
    if (!text)
        return "";
    return text.replace(/[_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}
const escape = escapeMarkdown;
function formatDayBlock(date, lessons) {
    const day = DAY_NAMES_SHORT[date.getDay()];
    const d = String(date.getDate()).padStart(2, "0");
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const dateStr = escape(`${day} ~ ${d}.${m}`);
    const lines = [];
    lines.push(`>*${dateStr}*`);
    if (lessons.length === 0) {
        lines.push(`>Выходной`);
        return lines.join("\n");
    }
    lessons.forEach((lesson, index) => {
        const cleanSubject = lesson.subject
            .replace(/\n/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        lines.push(`>${escape(cleanSubject)}`);
        if (lesson.teacher && lesson.teacher.trim() !== "") {
            const cleanTeacher = lesson.teacher
                .replace(/\n/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            lines.push(`>${escape(cleanTeacher)}`);
        }
        const timeLine = `${lesson.time}  ${lesson.type || ""}  ${lesson.room || ""}`.trim();
        lines.push(`>${escape(timeLine)}`);
        if (index < lessons.length - 1) {
            lines.push(`>`);
        }
    });
    return lines.join("\n");
}
function formatDaySchedule(group, date, lessons) {
    const lines = [];
    lines.push(escape(`📚 ${group}`));
    lines.push("");
    lines.push(formatDayBlock(date, lessons));
    return lines.join("\n");
}
function formatWeekSchedule(group, weekStart, weekData) {
    const lines = [];
    lines.push(escape(`📚 ${group}`));
    lines.push("");
    const order = [1, 2, 3, 4, 5, 6, 0];
    for (const dayOfWeek of order) {
        const date = new Date(weekStart);
        const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
        date.setDate(weekStart.getDate() + diff);
        const lessons = weekData.get(dayOfWeek) ?? [];
        lines.push(formatDayBlock(date, lessons));
        lines.push("");
    }
    return lines.join("\n").trim();
}
function formatError(error) {
    if (error instanceof Error) {
        if (error.message === "GROUP_NOT_FOUND") {
            return "❌ Группа не найдена\\. Проверьте правильность ввода\\.\nПример: М8О\\-103БВ\\-25";
        }
        // Твой новый текст
        if (error.message === "MAI_SITE_TIMEOUT") {
            return "⚠️ Не удалось достучаться до сайта МАИ, вероятно он сломался\\. Такое нередко бывает\\( Скоро эта проблема будет исправлена на уровне бота";
        }
    }
    return "⚠️ Не удалось загрузить расписание\\. Попробуйте позже\\.";
}
