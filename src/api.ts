import * as cheerio from "cheerio";
import https from "https";
import nodeFetch from "node-fetch";
import { createClient } from "@supabase/supabase-js";
import { Lesson, ExamEntry } from "./types";
import { sortExamsChronologically } from "./formatter";

// Сайт МАИ использует сертификат Минцифры (Russian Trusted Root CA),
// которого нет в стандартном наборе сертификатов Node.js.
// Используем отдельный агент только для запросов к mai.ru.
const maiAgent = new https.Agent({ rejectUnauthorized: false });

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
          agent: maiAgent,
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

  const month = d.getMonth(); 
  const year = d.getFullYear();

  let anchorDate: Date;

  if (month >= 7) {

    anchorDate = new Date(year, 8, 1);
  } else {

    anchorDate = new Date(year, 1, 9);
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
      

      if (attempt === retries || err.message === "GROUP_NOT_FOUND") {
        throw err;
      }

      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error("MAI_SITE_TIMEOUT");
}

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
        agent: maiAgent,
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


    if (!response.ok) {
      throw new Error(`MAI_SERVER_ERROR_${response.status}`);
    }

    const html = await response.text();
    
    if (!html.includes("mb-4") && !html.includes("Расписание")) {
      throw new Error("INVALID_HTML_RESPONSE");
    }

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

async function fetchSessionFromMAI(
  group: string,
  retries = 5,
  delayMs = 1500,
): Promise<ExamEntry[]> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      return await _fetchSessionFromMAIOnce(group);
    } catch (err: any) {
      console.log(
        `⚠️ Попытка ${attempt}/${retries} (сессия) не удалась для ${group}: ${err.message}`,
      );

      if (attempt === retries || err.message === "GROUP_NOT_FOUND") {
        throw err;
      }

      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error("MAI_SITE_TIMEOUT");
}

async function _fetchSessionFromMAIOnce(group: string): Promise<ExamEntry[]> {
  const encoded = encodeURIComponent(group);
  const url = `https://mai.ru/education/studies/schedule/session/index.php?group=${encoded}`;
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
          Referer: "https://mai.ru/education/studies/schedule/session/groups.php",
          Cookie: `schedule-st-group=${encoded}; schedule-group-cache=2.3; PHPSESSID=${sessId}; cookie_message=1`,
        },
        signal: controller.signal as any,
        agent: maiAgent,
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
  } catch (err: any) {
    if (err.name === "AbortError") throw new Error("MAI_SITE_TIMEOUT");
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export function parseSessionSchedule(html: string): ExamEntry[] {
  const $ = cheerio.load(html);
  const exams: ExamEntry[] = [];

  $(".step-item").each((_, item) => {
    const $item = $(item);
    const dateStr = $item
      .find(".step-title")
      .first()
      .text()
      .replace(/\u00A0/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!dateStr) return;

    $item.find(".step-content > .mb-4").each((_, examEl) => {
      const $exam = $(examEl);
      const $p = $exam.find("p.mb-2").first().clone();


      const rawType = $p.find("span").text().trim();
      $p.find("span").remove();

      const subject = $p.text().replace(/\s+/g, " ").trim();
      if (!subject) return;

      const type =
        rawType.replace(/^\((.*)\)$/, "$1").trim() || "Экзамен";

      let time = "";
      const teachers: string[] = [];
      const rooms: string[] = [];

      $exam.find(".list-inline-item").each((_, li) => {
        const $li = $(li);
        if ($li.find(".fa-map-marker-alt").length > 0) {
          const roomText = $li.text().replace(/\s+/g, " ").trim();
          if (roomText) rooms.push(roomText);
          return;
        }

        const teacherLinks = $li.find("a");
        if (teacherLinks.length > 0) {
          teacherLinks.each((__, a) => {
            const tName = $(a).text().replace(/\s+/g, " ").trim();
            if (tName) teachers.push(tName);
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

  return sortExamsChronologically(exams);
}

const EXAM_TTL_HOURS = 6;
const EMPTY_EXAM_TTL_MINUTES = 30;
const updatingExams = new Map<string, Promise<ExamEntry[]>>();

export async function forceUpdateExams(group: string): Promise<ExamEntry[]> {
  if (updatingExams.has(group)) {
    return updatingExams.get(group)!;
  }
  const promise = (async () => {
    console.log(`Загрузка расписания сессии с МАИ: ${group}`);
    const allExams = await fetchSessionFromMAI(group);

    try {
      const { error: metaError } = await supabase
        .from("exam_cache_meta")
        .upsert(
          { group_name: group, updated_at: new Date().toISOString() },
          { onConflict: "group_name" },
        );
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
      console.log(
        `БД: экзамены обновлены — ${group} (найдено: ${allExams.length})`,
      );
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
            forceUpdateExams(group).catch((err) =>
              console.log(
                `Фоновое обновление сессии не удалось — ${group}: ${err.message}`,
              ),
            );
          }
          return exams as ExamEntry[];
        }

        if (ageMinutes < EMPTY_EXAM_TTL_MINUTES) {
          console.log(
            `БД (${ageMinutes.toFixed(0)}м): сессия пока пустая — ${group}`,
          );
          return [];
        }
      }
    }
  } catch (err) {
    console.error("Ошибка чтения экзаменов из БД:", err);
  }

  return await forceUpdateExams(group);
}