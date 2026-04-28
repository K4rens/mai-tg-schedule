import * as cheerio from "cheerio";
import nodeFetch from "node-fetch";
import { Lesson } from "./types";

// Кэш сессии
let cachedSession: string | null = null;
let sessionExpiry: number = 0;

// Кэш расписания: ключ = "группа_номерНедели"
// Хранит данные на 48 часов
interface WeekCache {
  data: Map<number, Lesson[]>; // dayOfWeek -> lessons
  expiry: number;
}
const scheduleCache = new Map<string, WeekCache>();

// --- НОВОЕ: Универсальная функция для ограничения времени любого запроса ---
function getTimeoutSignal(ms: number) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), ms);
  return { signal: controller.signal, timeoutId };
}

async function getSession(): Promise<string> {
  const now = Date.now();
  if (cachedSession && now < sessionExpiry) return cachedSession;

  // Ограничиваем запрос сессии до 15 секунд
  const { signal, timeoutId } = getTimeoutSignal(15000);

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
        signal: signal as any,
      },
    );

    const setCookie = response.headers.get("set-cookie") || "";
    const phpSessMatch = setCookie.match(/PHPSESSID=([^;]+)/);
    cachedSession = phpSessMatch ? phpSessMatch[1] : "";
    sessionExpiry = now + 60 * 60 * 1000; // Сессия живет 1 час

    return cachedSession;
  } catch (err: any) {
    if (err.name === "AbortError") {
      throw new Error("MAI_SITE_TIMEOUT");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

function getWeekNumber(date: Date): number {
  const ANCHOR_DATE = new Date("2026-04-20");
  const ANCHOR_WEEK = 11;

  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);

  const diffMs = d.getTime() - ANCHOR_DATE.getTime();
  const diffWeeks = Math.round(diffMs / (7 * 24 * 60 * 60 * 1000));

  return ANCHOR_WEEK + diffWeeks;
}

async function fetchWeekData(
  group: string,
  weekNum: number,
): Promise<Map<number, Lesson[]>> {
  const cacheKey = `${group}_${weekNum}`;
  const now = Date.now();

  const cached = scheduleCache.get(cacheKey);
  if (cached && now < cached.expiry) {
    console.log(`Кэш: ${cacheKey}`);
    return cached.data;
  }

  console.log(`Загрузка с сайта: ${cacheKey}`);

  const encoded = encodeURIComponent(group);
  const url = `https://mai.ru/education/studies/schedule/index.php?group=${encoded}&week=${weekNum}`;

  const phpSessId = await getSession();

  // Ограничиваем запрос расписания до 15 секунд
  const { signal, timeoutId } = getTimeoutSignal(15000);

  try {
    const doRequest = async (sessId: string) =>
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
        signal: signal as any,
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

    const html = await response.text();
    if (!html.includes("step-item")) throw new Error("GROUP_NOT_FOUND");

    const weekData = parseWholeWeek(html);

    scheduleCache.set(cacheKey, {
      data: weekData,
      expiry: now + 3600 * 48,
    });

    return weekData;
  } catch (err: any) {
    if (err.name === "AbortError") {
      throw new Error("MAI_SITE_TIMEOUT");
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getSchedule(
  group: string,
  date: Date,
): Promise<Lesson[]> {
  if (process.env.USE_MOCK === "true") return getMockSchedule(group, date);

  const weekNum = getWeekNumber(date);
  const weekData = await fetchWeekData(group, weekNum);

  const dayOfWeek = date.getDay();
  return weekData.get(dayOfWeek) ?? [];
}

// Парсит всю неделю и возвращает Map<dayOfWeek, Lesson[]>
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

    // Определяем день недели из заголовка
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
        if ($li.find(".fa-map-marker-alt").length > 0) {
          room = $li.text().trim();
        }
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

function getMockSchedule(group: string, date: Date): Lesson[] {
  const day = date.getDay();
  if (day === 0 || day === 6) return [];
  const validPrefixes = ["М", "Б", "А", "С"];
  if (!validPrefixes.some((p) => group.startsWith(p)))
    throw new Error("GROUP_NOT_FOUND");
  return [
    {
      subject: "Математический анализ",
      teacher: "Иванов И.И.",
      time: "09:00–10:30",
      type: "ЛК",
      room: "А-101",
    },
    {
      subject: "Физика",
      teacher: "Петрова А.С.",
      time: "10:45–12:15",
      type: "ПЗ",
      room: "Б-204",
    },
    {
      subject: "Теормех",
      teacher: "Сидоров В.В.",
      time: "13:00–14:30",
      type: "ЛР",
      room: "В-312",
    },
  ];
}
