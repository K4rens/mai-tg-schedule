import * as cheerio from "cheerio";
import nodeFetch from "node-fetch";
import { Lesson } from "./types";

const COOKIE = `schedule-st-group=%D0%9C8%D0%9E-203%D0%91%D0%92-24; schedule-group-cache=2.3; PHPSESSID=9SMGHIeClBYgcRdPWuMKVtkJfVwY9GIc; cookie_message=1`;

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

export async function getSchedule(
  group: string,
  date: Date,
): Promise<Lesson[]> {
  const useMock = process.env.USE_MOCK === "true";
  if (useMock) return getMockSchedule(group, date);
  return fetchScheduleFromSite(group, date);
}

async function fetchScheduleFromSite(
  group: string,
  date: Date,
): Promise<Lesson[]> {
  const encoded = encodeURIComponent(group);
  const weekNum = getWeekNumber(date);
  const url = `https://mai.ru/education/studies/schedule/index.php?group=${encoded}&week=${weekNum}`;

  const response = await nodeFetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "Accept-Language": "ru-RU,ru;q=0.9",
      Referer: "https://mai.ru/education/studies/schedule/groups.php",
      Cookie: `schedule-st-group=${encoded}; schedule-group-cache=2.3; PHPSESSID=9SMGHIeClBYgcRdPWuMKVtkJfVwY9GIc; cookie_message=1`,
    },
    redirect: "manual",
  });

  if (response.status === 302) {
    throw new Error("GROUP_NOT_FOUND");
  }

  const html = await response.text();
  if (!html.includes("step-item")) throw new Error("GROUP_NOT_FOUND");
  return parseScheduleHtml(html, date);
}

function parseScheduleHtml(html: string, targetDate: Date): Lesson[] {
  const $ = cheerio.load(html);
  const lessons: Lesson[] = [];

  const MONTH_MAP: Record<string, number> = {
    января: 1,
    февраля: 2,
    марта: 3,
    апреля: 4,
    мая: 5,
    июня: 6,
    июля: 7,
    августа: 8,
    сентября: 9,
    октября: 10,
    ноября: 11,
    декабря: 12,
  };

  const targetDateNum = targetDate.getDate();
  const targetMonth = targetDate.getMonth() + 1;

  $(".step-item").each((_, item) => {
    const $item = $(item);
    const titleText = $item
      .find(".step-title")
      .text()
      .replace(/\u00A0/g, " ")
      .trim();

    const match = titleText.match(/(\d+)\s+(\S+)/);
    if (!match) return;

    const dayNum = parseInt(match[1], 10);
    const monthNum = MONTH_MAP[match[2].toLowerCase()];

    if (dayNum !== targetDateNum || monthNum !== targetMonth) return;

    $item.find(".step-content > .mb-4").each((_, lessonEl) => {
      const $lesson = $(lessonEl);

      const subjectRaw = $lesson.find("p.mb-2").text().trim();
      const subject = subjectRaw.replace(/\s*(ЛК|ПЗ|ЛР)\s*$/, "").trim();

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

      if (!subject) return;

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
  });

  return lessons;
}

function getMockSchedule(group: string, date: Date): Lesson[] {
  const day = date.getDay();
  if (day === 0 || day === 6) return [];

  const validPrefixes = ["М", "Б", "А", "С"];
  if (!validPrefixes.some((p) => group.startsWith(p))) {
    throw new Error("GROUP_NOT_FOUND");
  }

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
