"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.escapeMarkdown = escapeMarkdown;
exports.formatDaySchedule = formatDaySchedule;
exports.formatWeekSchedule = formatWeekSchedule;
exports.formatError = formatError;
exports.formatExamsSchedule = formatExamsSchedule;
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
        if (error.message === "MAI_SITE_TIMEOUT") {
            return "⚠️ Не удалось достучаться до сайта МАИ, вероятно он сломался\\. Такое нередко бывает\\( Скоро эта проблема будет исправлена на уровне бота";
        }
    }
    return "⚠️ Не удалось загрузить расписание\\. Попробуйте позже\\.";
}
function formatExamsSchedule(group, exams) {
    const lines = [];
    lines.push(escapeMarkdown(`📅 Сессия и экзамены — ${group}`));
    lines.push("");
    if (exams.length === 0) {
        lines.push("📭 _Расписание экзаменов пока не найдено или ещё не опубликовано\\._");
        return lines.join("\n");
    }
    const grouped = new Map();
    exams.forEach((e) => {
        if (!grouped.has(e.date))
            grouped.set(e.date, []);
        grouped.get(e.date).push(e);
    });
    grouped.forEach((dayExams, dateStr) => {
        lines.push(`>*${escapeMarkdown(dateStr)}*`);
        dayExams.forEach((exam) => {
            const cleanSubject = exam.subject
                .replace(/\n/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            const typeAndTime = `${exam.time} ~ ${exam.type}`;
            lines.push(`>${escapeMarkdown(typeAndTime)}`);
            lines.push(`>${escapeMarkdown(cleanSubject)}`);
            if (exam.teacher && exam.teacher.trim() !== "") {
                lines.push(`>👨‍🏫 ${escapeMarkdown(exam.teacher.trim())}`);
            }
            if (exam.room && exam.room.trim() !== "") {
                lines.push(`>🚪 ${escapeMarkdown(exam.room.trim())}`);
            }
            lines.push(`>`);
        });
        lines.push("");
    });
    return lines.join("\n").trim();
}
