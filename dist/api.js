"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getWeekData = getWeekData;
exports.prefetchWeeksForGroup = prefetchWeeksForGroup;
exports.getSchedule = getSchedule;
exports.getWeekNumber = getWeekNumber;
exports.parseSessionSchedule = parseSessionSchedule;
exports.forceUpdateExams = forceUpdateExams;
exports.getExamSchedule = getExamSchedule;
const cheerio = __importStar(require("cheerio"));
const node_fetch_1 = __importDefault(require("node-fetch"));
const supabase_js_1 = require("@supabase/supabase-js");
const supabase = (0, supabase_js_1.createClient)(process.env.SUPABASE_URL, process.env.SUPABASE_KEY);
let cachedSession = null;
let sessionExpiry = 0;
let sessionPromise = null;
async function getSession() {
    const now = Date.now();
    if (cachedSession && now < sessionExpiry)
        return cachedSession;
    if (sessionPromise)
        return sessionPromise;
    sessionPromise = (async () => {
        try {
            const response = await (0, node_fetch_1.default)("https://mai.ru/education/studies/schedule/groups.php", {
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                    "Accept-Language": "ru-RU,ru;q=0.9",
                },
                redirect: "follow",
            });
            const setCookie = response.headers.get("set-cookie") || "";
            const match = setCookie.match(/PHPSESSID=([^;]+)/);
            cachedSession = match ? match[1] : "";
            sessionExpiry = Date.now() + 60 * 60 * 1000;
            return cachedSession;
        }
        finally {
            sessionPromise = null;
        }
    })();
    return sessionPromise;
}
function getWeekNumber(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    const month = d.getMonth(); // 0-11
    const year = d.getFullYear();
    let anchorDate;
    if (month >= 7) {
        // Начиная с августа (7) считаем, что идет Осенний семестр
        anchorDate = new Date(year, 8, 1); // 1 сентября
    }
    else {
        // Весенний семестр
        anchorDate = new Date(year, 1, 9); // ~9 февраля
    }
    const anchorDay = anchorDate.getDay();
    const anchorDiff = anchorDay === 0 ? -6 : 1 - anchorDay;
    anchorDate.setDate(anchorDate.getDate() + anchorDiff);
    const targetDay = d.getDay();
    const targetDiff = targetDay === 0 ? -6 : 1 - targetDay;
    d.setDate(d.getDate() + targetDiff);
    const diffMs = d.getTime() - anchorDate.getTime();
    const diffWeeks = Math.round(diffMs / (7 * 24 * 60 * 60 * 1000));
    return Math.max(1, 1 + diffWeeks);
}
// Обертка с логикой повторных попыток (Retry)
async function fetchFromMAI(group, weekNum, retries = 5, delayMs = 1500) {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            return await _fetchFromMAIOnce(group, weekNum);
        }
        catch (err) {
            console.log(`⚠️ Попытка ${attempt}/${retries} не удалась для ${group} (неделя ${weekNum}): ${err.message}`);
            // Если это последняя попытка или группа реально не найдена (302 редирект), пробрасываем ошибку дальше
            if (attempt === retries || err.message === "GROUP_NOT_FOUND") {
                throw err;
            }
            // Ждем перед следующим запросом
            await new Promise((r) => setTimeout(r, delayMs));
        }
    }
    throw new Error("MAI_SITE_TIMEOUT");
}
// Функция одиночного запроса с защитой от сломанного кэша
async function _fetchFromMAIOnce(group, weekNum) {
    const encoded = encodeURIComponent(group);
    const url = `https://mai.ru/education/studies/schedule/index.php?group=${encoded}&week=${weekNum}`;
    const phpSessId = await getSession();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
        const doRequest = (sessId) => (0, node_fetch_1.default)(url, {
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "ru-RU,ru;q=0.9",
                Referer: "https://mai.ru/education/studies/schedule/groups.php",
                Cookie: `schedule-st-group=${encoded}; schedule-group-cache=2.3; PHPSESSID=${sessId}; cookie_message=1`,
            },
            signal: controller.signal,
            redirect: "manual",
        });
        let response = await doRequest(phpSessId);
        if (response.status === 302) {
            cachedSession = null;
            sessionExpiry = 0;
            const newSess = await getSession();
            response = await doRequest(newSess);
            if (response.status === 302)
                throw new Error("GROUP_NOT_FOUND");
        }
        // --- ФИКС 1: Защита от ошибок сервера МАИ (502, 504 и тд) ---
        if (!response.ok) {
            throw new Error(`MAI_SERVER_ERROR_${response.status}`);
        }
        const html = await response.text();
        // --- ФИКС 2: Защита от левых страниц (заглушки провайдеров/Cloudflare) ---
        if (!html.includes("mb-4") && !html.includes("Расписание")) {
            throw new Error("INVALID_HTML_RESPONSE");
        }
        // Если страница МАИ нормальная, но пар реально нет - возвращаем пустую неделю
        if (!html.includes("step-item")) {
            return new Map();
        }
        return parseWholeWeek(html);
    }
    catch (err) {
        if (err.name === "AbortError")
            throw new Error("MAI_SITE_TIMEOUT");
        throw err;
    }
    finally {
        clearTimeout(timeoutId);
    }
}
function parseWholeWeek(html) {
    const $ = cheerio.load(html);
    const result = new Map();
    const DAY_MAP = {
        пн: 1,
        вт: 2,
        ср: 3,
        чт: 4,
        пт: 5,
        сб: 6,
        вс: 0,
    };
    $(".step-item").each((_, item) => {
        const $item = $(item);
        const titleText = $item
            .find(".step-title")
            .text()
            .replace(/\u00A0/g, " ")
            .trim();
        const dayMatch = titleText.match(/^(\S+),/);
        const dayOfWeek = dayMatch ? DAY_MAP[dayMatch[1].toLowerCase()] : undefined;
        if (dayOfWeek === undefined)
            return;
        const lessons = [];
        $item.find(".step-content > .mb-4").each((_, lessonEl) => {
            const $lesson = $(lessonEl);
            const subjectRaw = $lesson.find("p.mb-2").text().trim();
            const subject = subjectRaw.replace(/\s*(ЛК|ПЗ|ЛР)\s*$/, "").trim();
            if (!subject)
                return;
            const type = $lesson
                .find(".badge[data-bs-original-title]")
                .attr("data-bs-original-title") ||
                $lesson.find(".badge").text().trim() ||
                "";
            const time = (() => {
                let t = "";
                $lesson.find(".list-inline-item").each((_, li) => {
                    const text = $(li).text().trim();
                    if (text.includes("–") || text.includes("-")) {
                        t = text;
                        return false;
                    }
                });
                return t;
            })();
            const teacher = $lesson.find(".list-inline-item a").first().text().trim() || "";
            let room = "";
            $lesson.find(".list-inline-item").each((_, li) => {
                const $li = $(li);
                if ($li.find(".fa-map-marker-alt").length > 0)
                    room = $li.text().trim();
            });
            const typeShort = {
                Лекция: "ЛК",
                "Практическое занятие": "ПЗ",
                "Лабораторная работа": "ЛР",
            };
            lessons.push({
                subject,
                teacher,
                time,
                type: typeShort[type] || type,
                room,
            });
        });
        result.set(dayOfWeek, lessons);
    });
    return result;
}
function mapToObject(map) {
    const obj = {};
    for (const [day, lessons] of map)
        obj[String(day)] = lessons;
    return obj;
}
function objectToMap(obj) {
    const map = new Map();
    for (const [day, lessons] of Object.entries(obj))
        map.set(Number(day), lessons);
    return map;
}
const TTL_HOURS = 6;
async function readFromDB(group, weekNum) {
    const { data: row } = await supabase
        .from("schedules")
        .select("data, updated_at")
        .eq("group_name", group)
        .eq("week_number", weekNum)
        .single();
    if (!row)
        return null;
    const ageHours = (Date.now() - new Date(row.updated_at).getTime()) / (1000 * 60 * 60);
    return { data: objectToMap(row.data), ageHours };
}
async function saveToDB(group, weekNum, fresh) {
    const now = new Date().toISOString();
    const dataObj = mapToObject(fresh);
    const { data: existingRow } = await supabase
        .from("schedules")
        .select("id")
        .eq("group_name", group)
        .eq("week_number", weekNum)
        .maybeSingle();
    if (existingRow) {
        await supabase
            .from("schedules")
            .update({ data: dataObj, updated_at: now })
            .eq("id", existingRow.id);
        console.log(`БД: данные обновлены — ${group} неделя ${weekNum}`);
    }
    else {
        await supabase.from("schedules").insert({
            group_name: group,
            week_number: weekNum,
            data: dataObj,
            updated_at: now,
        });
        console.log(`БД: новая запись — ${group} неделя ${weekNum}`);
    }
}
async function refreshInBackground(group, weekNum) {
    try {
        const fresh = await fetchFromMAI(group, weekNum);
        await saveToDB(group, weekNum, fresh);
    }
    catch (err) {
        console.log(`Фоновое обновление не удалось — ${group} неделя ${weekNum}: ${err.message}`);
    }
}
async function getWeekData(group, weekNum) {
    const cached = await readFromDB(group, weekNum);
    if (cached) {
        console.log(`БД (${cached.ageHours.toFixed(1)}ч): ${group} неделя ${weekNum}`);
        if (cached.ageHours >= TTL_HOURS) {
            console.log(`Фоновое обновление запущено — ${group} неделя ${weekNum}`);
            refreshInBackground(group, weekNum);
        }
        return cached.data;
    }
    console.log(`Загрузка с МАИ: ${group} неделя ${weekNum}`);
    const fresh = await fetchFromMAI(group, weekNum);
    await saveToDB(group, weekNum, fresh);
    return fresh;
}
async function prefetchWeeksForGroup(group, currentWeek, count = 3) {
    const weeks = [
        currentWeek,
        currentWeek + 1,
        currentWeek + 2,
        currentWeek + 3,
    ].slice(0, count + 1);
    await Promise.allSettled(weeks.map(async (weekNum) => {
        const cached = await readFromDB(group, weekNum);
        if (!cached) {
            console.log(`Prefetch: Загрузка с МАИ: ${group} неделя ${weekNum}`);
            const fresh = await fetchFromMAI(group, weekNum);
            await saveToDB(group, weekNum, fresh);
        }
        else if (cached.ageHours >= TTL_HOURS) {
            console.log(`Prefetch: Фоновое обновление: ${group} неделя ${weekNum}`);
            const fresh = await fetchFromMAI(group, weekNum);
            await saveToDB(group, weekNum, fresh);
        }
    }));
}
async function getSchedule(group, date) {
    if (process.env.USE_MOCK === "true")
        return [];
    const weekNum = getWeekNumber(date);
    const weekData = await getWeekData(group, weekNum);
    return weekData.get(date.getDay()) ?? [];
}
async function fetchSessionFromMAI(group, retries = 5, delayMs = 1500) {
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            return await _fetchSessionFromMAIOnce(group);
        }
        catch (err) {
            console.log(`⚠️ Попытка ${attempt}/${retries} (сессия) не удалась для ${group}: ${err.message}`);
            if (attempt === retries || err.message === "GROUP_NOT_FOUND") {
                throw err;
            }
            await new Promise((r) => setTimeout(r, delayMs));
        }
    }
    throw new Error("MAI_SITE_TIMEOUT");
}
async function _fetchSessionFromMAIOnce(group) {
    const encoded = encodeURIComponent(group);
    const url = `https://mai.ru/education/studies/schedule/session/index.php?group=${encoded}`;
    const phpSessId = await getSession();
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 15000);
    try {
        const doRequest = (sessId) => (0, node_fetch_1.default)(url, {
            headers: {
                "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
                Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                "Accept-Language": "ru-RU,ru;q=0.9",
                Referer: "https://mai.ru/education/studies/schedule/session/groups.php",
                Cookie: `schedule-st-group=${encoded}; schedule-group-cache=2.3; PHPSESSID=${sessId}; cookie_message=1`,
            },
            signal: controller.signal,
            redirect: "manual",
        });
        let response = await doRequest(phpSessId);
        if (response.status === 302) {
            cachedSession = null;
            sessionExpiry = 0;
            const newSess = await getSession();
            response = await doRequest(newSess);
            if (response.status === 302)
                throw new Error("GROUP_NOT_FOUND");
        }
        if (!response.ok) {
            throw new Error(`MAI_SERVER_ERROR_${response.status}`);
        }
        const html = await response.text();
        if (!html.includes("Расписание")) {
            throw new Error("INVALID_HTML_RESPONSE");
        }
        if (!html.includes("step-item")) {
            return [];
        }
        return parseSessionSchedule(html);
    }
    catch (err) {
        if (err.name === "AbortError")
            throw new Error("MAI_SITE_TIMEOUT");
        throw err;
    }
    finally {
        clearTimeout(timeoutId);
    }
}
function parseSessionSchedule(html) {
    const $ = cheerio.load(html);
    const exams = [];
    $(".step-item").each((_, item) => {
        const $item = $(item);
        const dateStr = $item
            .find(".step-title")
            .first()
            .text()
            .replace(/\u00A0/g, " ")
            .replace(/\s+/g, " ")
            .trim();
        if (!dateStr)
            return;
        $item.find(".step-content > .mb-4").each((_, examEl) => {
            const $exam = $(examEl);
            const $p = $exam.find("p.mb-2").first().clone();
            // На сайте МАИ у span бывает опечатка в атрибуте `сlass` (кириллическая `с`),
            // поэтому ищем тег span напрямую, а не по классу `.badge`
            const rawType = $p.find("span").text().trim();
            $p.find("span").remove();
            const subject = $p.text().replace(/\s+/g, " ").trim();
            if (!subject)
                return;
            const type = rawType.replace(/^\((.*)\)$/, "$1").trim() || "Экзамен";
            let time = "";
            const teachers = [];
            const rooms = [];
            $exam.find(".list-inline-item").each((_, li) => {
                const $li = $(li);
                if ($li.find(".fa-map-marker-alt").length > 0) {
                    const roomText = $li.text().replace(/\s+/g, " ").trim();
                    if (roomText)
                        rooms.push(roomText);
                    return;
                }
                const teacherLinks = $li.find("a");
                if (teacherLinks.length > 0) {
                    teacherLinks.each((__, a) => {
                        const tName = $(a).text().replace(/\s+/g, " ").trim();
                        if (tName)
                            teachers.push(tName);
                    });
                    return;
                }
                const text = $li.text().replace(/\s+/g, " ").trim();
                if (!time && /\d{1,2}:\d{2}/.test(text)) {
                    time = text;
                }
            });
            exams.push({
                date: dateStr,
                subject,
                teacher: teachers.join(", "),
                time,
                type,
                room: rooms.join(", "),
            });
        });
    });
    return exams;
}
const EXAM_TTL_HOURS = 6;
const EMPTY_EXAM_TTL_MINUTES = 30;
const updatingExams = new Map();
async function forceUpdateExams(group) {
    if (updatingExams.has(group)) {
        return updatingExams.get(group);
    }
    const promise = (async () => {
        console.log(`Загрузка расписания сессии с МАИ: ${group}`);
        const allExams = await fetchSessionFromMAI(group);
        try {
            const { error: metaError } = await supabase
                .from("exam_cache_meta")
                .upsert({ group_name: group, updated_at: new Date().toISOString() }, { onConflict: "group_name" });
            if (metaError) {
                console.error("Ошибка сохранения exam_cache_meta:", metaError.message);
            }
            const { error: deleteError } = await supabase
                .from("exams")
                .delete()
                .eq("group_name", group);
            if (deleteError) {
                console.error("Ошибка очистки exams:", deleteError.message);
            }
            if (allExams.length > 0) {
                const inserts = allExams.map((e) => ({ group_name: group, ...e }));
                const { error: insertError } = await supabase
                    .from("exams")
                    .insert(inserts);
                if (insertError) {
                    console.error("Ошибка записи exams:", insertError.message);
                }
            }
            console.log(`БД: экзамены обновлены — ${group} (найдено: ${allExams.length})`);
        }
        catch (dbError) {
            console.error("Ошибка при сохранении экзаменов в БД:", dbError);
        }
        return allExams;
    })();
    updatingExams.set(group, promise);
    try {
        return await promise;
    }
    finally {
        updatingExams.delete(group);
    }
}
async function getExamSchedule(group) {
    try {
        const { data: meta, error: metaError } = await supabase
            .from("exam_cache_meta")
            .select("updated_at")
            .eq("group_name", group)
            .maybeSingle();
        if (!metaError && meta) {
            const ageMs = Date.now() - new Date(meta.updated_at).getTime();
            const ageHours = ageMs / (1000 * 60 * 60);
            const ageMinutes = ageMs / (1000 * 60);
            const { data: exams, error: examsError } = await supabase
                .from("exams")
                .select("date, subject, teacher, time, type, room")
                .eq("group_name", group)
                .order("id", { ascending: true });
            if (!examsError && exams) {
                if (exams.length > 0) {
                    console.log(`БД (${ageHours.toFixed(1)}ч): экзамены из кэша — ${group}`);
                    if (ageHours >= EXAM_TTL_HOURS) {
                        console.log(`Фоновое обновление сессии запущено — ${group}`);
                        forceUpdateExams(group).catch((err) => console.log(`Фоновое обновление сессии не удалось — ${group}: ${err.message}`));
                    }
                    return exams;
                }
                if (ageMinutes < EMPTY_EXAM_TTL_MINUTES) {
                    console.log(`БД (${ageMinutes.toFixed(0)}м): сессия пока пустая — ${group}`);
                    return [];
                }
            }
        }
    }
    catch (err) {
        console.error("Ошибка чтения экзаменов из БД:", err);
    }
    return await forceUpdateExams(group);
}
