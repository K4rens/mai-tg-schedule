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
        // --- ТОЧЕЧНЫЙ ХАК ДЛЯ ИНДИВИДУАЛЬНЫХ ТРАЕКТОРИЙ ---
        if (cleanSubject.startsWith("Занятие в группах индивидуальных траекторий.")) {
            const parts = cleanSubject.split(". ");
            if (parts.length >= 2) {
                // Выводим первую часть с точкой
                lines.push(`>${escape(parts[0] + ".")}`);
                // Выводим вторую часть на новой строке
                lines.push(`>${escape(parts.slice(1).join(". "))}`);
            }
            else {
                lines.push(`>${escape(cleanSubject)}`);
            }
        }
        else {
            lines.push(`>${escape(cleanSubject)}`);
        }
        // -------------------------------------------------
        if (lesson.teacher && lesson.teacher.trim() !== "") {
            const cleanTeacher = lesson.teacher
                .replace(/\n/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            lines.push(`>${escape(cleanTeacher)}`);
        }
        const timeRoomType = `${lesson.time} ${lesson.room} ${lesson.type}`;
        lines.push(`>${escape(timeRoomType)}`);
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
function formatWeekSchedule(group, startDate, weekData, weekNumber) {
    const lines = [];
    lines.push(escape(`📚 ${group}`));
    lines.push("");
    weekData.forEach(({ date, lessons }) => {
        lines.push(formatDayBlock(date, lessons));
        lines.push("");
    });
    return lines.join("\n").trim();
}
function formatError(error) {
    if (error instanceof Error) {
        if (error.message === "GROUP_NOT_FOUND") {
            return "❌ Группа не найдена\\. Проверьте правильность написания \\(например, М3О\\-318Бк\\-21\\)\\.";
        }
        if (error.message === "FETCH_ERROR" ||
            error.message === "MAI_SITE_TIMEOUT") {
            return "⚠️ Не удалось достучаться до сайта МАИ, вероятно он сломался\\. Такое нередко бывает\\(";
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
        dayExams.forEach((exam, index) => {
            let cleanSubject = exam.subject
                .replace(/\n/g, " ")
                .replace(/\s+/g, " ")
                .trim();
            cleanSubject = cleanSubject
                .replace(/(?:\s*Экзамен|\s*Зачёт|\s*Зачет|\s*Консультация)+\s*$/i, "")
                .trim();
            const typeAndTime = [exam.time, exam.type].filter(Boolean).join(" ~ ");
            if (typeAndTime) {
                lines.push(`>${escapeMarkdown(typeAndTime)}`);
            }
            // На всякий случай добавил этот же хак и в расписание экзаменов
            if (cleanSubject.startsWith("Занятие в группах индивидуальных траекторий.")) {
                const parts = cleanSubject.split(". ");
                if (parts.length >= 2) {
                    lines.push(`>${escapeMarkdown(parts[0] + ".")}`);
                    lines.push(`>${escapeMarkdown(parts.slice(1).join(". "))}`);
                }
                else {
                    lines.push(`>${escapeMarkdown(cleanSubject)}`);
                }
            }
            else {
                lines.push(`>${escapeMarkdown(cleanSubject)}`);
            }
            if (exam.teacher) {
                lines.push(`>${escapeMarkdown(exam.teacher)}`);
            }
            if (exam.room) {
                lines.push(`>${escapeMarkdown(exam.room)}`);
            }
            if (index < dayExams.length - 1) {
                lines.push(`>`);
            }
        });
        lines.push("");
    });
    return lines.join("\n");
}
