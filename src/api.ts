import * as cheerio from "cheerio";
import nodeFetch from "node-fetch";
import { createClient } from "@supabase/supabase-js";
import { Lesson, ExamEntry } from "./types";

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_KEY!,
);

let cachedSession: string | null = null;
let sessionExpiry: number = 0;
let sessionPromise: Promise<string> | null = null;

async function getSession(): Promise<string> {
  const now = Date.now();
  if (cachedSession && now < sessionExpiry) return cachedSession;
  if (sessionPromise) return sessionPromise;

  sessionPromise = (async () => {
    try {
      const response = await nodeFetch(
        "https://mai.ru/education/studies/schedule/groups.php",
        {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ru-RU,ru;q=0.9",
          },
          redirect: "follow",
        },
      );

      const setCookie = response.headers.get("set-cookie") || "";
      const match = setCookie.match(/PHPSESSID=([^;]+)/);
      cachedSession = match ? match[1] : "";
      sessionExpiry = Date.now() + 60 * 60 * 1000;
      return cachedSession;
    } finally {
      sessionPromise = null;
    }
  })();

  return sessionPromise;
}

function getWeekNumber(date: Date): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);

  const month = d.getMonth(); // 0-11
  const year = d.getFullYear();

  let anchorDate: Date;

  if (month >= 7) {
    // Начиная с августа (7) считаем, что идет Осенний семестр
    anchorDate = new Date(year, 8, 1); // 1 сентября
  } else {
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
async function fetchFromMAI(
  group: string,
  weekNum: number,
  retries = 5,
  delayMs = 1500
): Promise<Map<number, Lesson[]>> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await _fetchFromMAIOnce(group, weekNum);
    } catch (err: any) {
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
async function _fetchFromMAIOnce(
  group: string,
  weekNum: number,
): Promise<Map<number, Lesson[]>> {
  const encoded = encodeURIComponent(group);
  const url = `https://mai.ru/education/studies/schedule/index.php?group=${encoded}&week=${weekNum}`;
  const phpSessId = await getSession();

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 15000);

  try {
    const doRequest = (sessId: string) =>
      nodeFetch(url, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
          Accept:
            "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "Accept-Language": "ru-RU,ru;q=0.9",
          Referer: "https://mai.ru/education/studies/schedule/groups.php",
          Cookie: `schedule-st-group=${encoded}; schedule-group-cache=2.3; PHPSESSID=${sessId}; cookie_message=1`,
        },
        signal: controller.signal as any,
        redirect: "manual",
      });

    let response = await doRequest(phpSessId);
    
    if (response.status === 302) {
      cachedSession = null;
      sessionExpiry = 0;
      const newSess = await getSession();
      response = await doRequest(newSess);
      if (response.status === 302) throw new Error("GROUP_NOT_FOUND");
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
  } catch (err: any) {
    if (err.name === "AbortError") throw new Error("MAI_SITE_TIMEOUT");
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

function parseWholeWeek(html: string): Map<number, Lesson[]> {
  const $ = cheerio.load(html);
  const result = new Map<number, Lesson[]>();

  const DAY_MAP: Record<string, number> = {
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
    if (dayOfWeek === undefined) return;

    const lessons: Lesson[] = [];

    $item.find(".step-content > .mb-4").each((_, lessonEl) => {
      const $lesson = $(lessonEl);
      const subjectRaw = $lesson.find("p.mb-2").text().trim();
      const subject = subjectRaw.replace(/\s*(ЛК|ПЗ|ЛР)\s*$/, "").trim();
      if (!subject) return;

      const type =
        $lesson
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

      const teacher =
        $lesson.find(".list-inline-item a").first().text().trim() || "";
      let room = "";
      $lesson.find(".list-inline-item").each((_, li) => {
        const $li = $(li);
        if ($li.find(".fa-map-marker-alt").length > 0) room = $li.text().trim();
      });

      const typeShort: Record<string, string> = {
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

function mapToObject(map: Map<number, Lesson[]>): Record<string, Lesson[]> {
  const obj: Record<string, Lesson[]> = {};
  for (const [day, lessons] of map) obj[String(day)] = lessons;
  return obj;
}

function objectToMap(obj: Record<string, Lesson[]>): Map<number, Lesson[]> {
  const map = new Map<number, Lesson[]>();
  for (const [day, lessons] of Object.entries(obj))
    map.set(Number(day), lessons);
  return map;
}

const TTL_HOURS = 6;

async function readFromDB(
  group: string,
  weekNum: number,
): Promise<{ data: Map<number, Lesson[]>; ageHours: number } | null> {
  const { data: row } = await supabase
    .from("schedules")
    .select("data, updated_at")
    .eq("group_name", group)
    .eq("week_number", weekNum)
    .single();

  if (!row) return null;
  const ageHours =
    (Date.now() - new Date(row.updated_at).getTime()) / (1000 * 60 * 60);
  return { data: objectToMap(row.data), ageHours };
}

async function saveToDB(
  group: string,
  weekNum: number,
  fresh: Map<number, Lesson[]>,
): Promise<void> {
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
  } else {
    await supabase.from("schedules").insert({
      group_name: group,
      week_number: weekNum,
      data: dataObj,
      updated_at: now,
    });
    console.log(`БД: новая запись — ${group} неделя ${weekNum}`);
  }
}

async function refreshInBackground(
  group: string,
  weekNum: number,
): Promise<void> {
  try {
    const fresh = await fetchFromMAI(group, weekNum);
    await saveToDB(group, weekNum, fresh);
  } catch (err: any) {
    console.log(
      `Фоновое обновление не удалось — ${group} неделя ${weekNum}: ${err.message}`,
    );
  }
}

export async function getWeekData(
  group: string,
  weekNum: number,
): Promise<Map<number, Lesson[]>> {
  const cached = await readFromDB(group, weekNum);
  if (cached) {
    console.log(
      `БД (${cached.ageHours.toFixed(1)}ч): ${group} неделя ${weekNum}`,
    );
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

export async function prefetchWeeksForGroup(
  group: string,
  currentWeek: number,
  count = 3,
): Promise<void> {
  const weeks = [
    currentWeek,
    currentWeek + 1,
    currentWeek + 2,
    currentWeek + 3,
  ].slice(0, count + 1);
  await Promise.allSettled(
    weeks.map(async (weekNum) => {
      const cached = await readFromDB(group, weekNum);
      if (!cached) {
        console.log(`Prefetch: Загрузка с МАИ: ${group} неделя ${weekNum}`);
        const fresh = await fetchFromMAI(group, weekNum);
        await saveToDB(group, weekNum, fresh);
      } else if (cached.ageHours >= TTL_HOURS) {
        console.log(`Prefetch: Фоновое обновление: ${group} неделя ${weekNum}`);
        const fresh = await fetchFromMAI(group, weekNum);
        await saveToDB(group, weekNum, fresh);
      }
    }),
  );
}

export async function getSchedule(
  group: string,
  date: Date,
): Promise<Lesson[]> {
  if (process.env.USE_MOCK === "true") return [];
  const weekNum = getWeekNumber(date);
  const weekData = await getWeekData(group, weekNum);
  return weekData.get(date.getDay()) ?? [];
}

export { getWeekNumber };

function getMonday(date: Date): Date {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  return new Date(d.setDate(diff));
}

function getSessionWeeks(currentDate: Date = new Date()): Date[] {
  const currentMonth = currentDate.getMonth();
  const currentYear = currentDate.getFullYear();
  const weeks: Date[] = [];

  if (currentMonth >= 8 || currentMonth <= 1) {
    const startYear = currentMonth <= 1 ? currentYear - 1 : currentYear;
    const start = new Date(startYear, 11, 15);
    const end = new Date(startYear + 1, 1, 15);
    let current = getMonday(start);
    while (current < end) {
      weeks.push(new Date(current));
      current.setDate(current.getDate() + 7);
    }
  } else {
    const start = new Date(currentYear, 4, 15);
    const end = new Date(currentYear, 6, 15);
    let current = getMonday(start);
    while (current < end) {
      weeks.push(new Date(current));
      current.setDate(current.getDate() + 7);
    }
  }
  return weeks;
}

const updatingExams = new Map<string, Promise<ExamEntry[]>>();

export async function forceUpdateExams(group: string): Promise<ExamEntry[]> {
  if (updatingExams.has(group)) {
    return updatingExams.get(group)!;
  }
  const promise = (async () => {
    console.log(`Загрузка экзаменов с МАИ: ${group}`);
    const sessionWeeks = getSessionWeeks();
    const allExams: ExamEntry[] = [];
    for (const weekDate of sessionWeeks) {
      const weekNum = getWeekNumber(weekDate);
      try {
        const weekSchedule = await fetchFromMAI(group, weekNum);
        for (const [dayOfWeek, lessons] of weekSchedule.entries()) {
          const examsOnly = lessons.filter((lesson) => {
            const t = lesson.type.toUpperCase();
            const s = lesson.subject.toUpperCase();
            return (
              t.includes("ЭКЗ") ||
              t.includes("КОНС") ||
              t.includes("ЗАЧ") ||
              s.includes("ЭКЗАМЕН")
            );
          });
          if (examsOnly.length > 0) {
            const examDate = new Date(weekDate);
            const diff = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
            examDate.setDate(weekDate.getDate() + diff);
            const dayNames = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];
            const d = String(examDate.getDate()).padStart(2, "0");
            const m = String(examDate.getMonth() + 1).padStart(2, "0");
            const dateStr = `${dayNames[examDate.getDay()]} ~ ${d}.${m}`;
            for (const exam of examsOnly) {
              allExams.push({
                date: dateStr,
                subject: exam.subject,
                teacher: exam.teacher,
                time: exam.time,
                type: exam.type,
                room: exam.room,
              });
            }
          }
        }
      } catch (err) {
        continue;
      }
    }
    try {
      await supabase
        .from("exam_cache_meta")
        .upsert(
          { group_name: group, updated_at: new Date().toISOString() },
          { onConflict: "group_name" },
        );
      await supabase.from("exams").delete().eq("group_name", group);
      if (allExams.length > 0) {
        const inserts = allExams.map((e) => ({ group_name: group, ...e }));
        await supabase.from("exams").insert(inserts);
      }
      console.log(`БД: экзамены обновлены — ${group}`);
    } catch (dbError) {
      console.error("Ошибка при сохранении экзаменов в БД:", dbError);
    }
    return allExams;
  })();
  updatingExams.set(group, promise);
  try {
    return await promise;
  } finally {
    updatingExams.delete(group);
  }
}

export async function getExamSchedule(group: string): Promise<ExamEntry[]> {
  try {
    const { data: meta } = await supabase
      .from("exam_cache_meta")
      .select("updated_at")
      .eq("group_name", group)
      .single();
    const CACHE_TTL = 24 * 60 * 60 * 1000;
    if (meta && Date.now() - new Date(meta.updated_at).getTime() < CACHE_TTL) {
      const { data: exams, error } = await supabase
        .from("exams")
        .select("date, subject, teacher, time, type, room")
        .eq("group_name", group);
      if (!error && exams && exams.length > 0) {
        console.log(`БД: экзамены отданы из кэша — ${group}`);
        return exams as ExamEntry[];
      }
    }
    return await forceUpdateExams(group);
  } catch (err) {
    return await forceUpdateExams(group);
  }
}