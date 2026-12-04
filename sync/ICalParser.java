package ru.narfu.ruz.next;

import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Разбор iCal-фида ruz.narfu.ru.
 *
 * Формат DESCRIPTION (6 строк через \n):
 *   6п (18:00-19:35)
 *   П: 111621_1
 *   Компьютерные технологии в машиностроении
 *   Лабораторная работа
 *   Шостенко Д.Н.
 *   ауд. 3304, наб. Северной Двины, д. 17, корп. 1
 */
public final class ICalParser {

    private ICalParser() {
    }

    public static List<Event> parse(String text) {
        List<Event> out = new ArrayList<Event>();
        if (text == null || text.indexOf("BEGIN:VEVENT") < 0) {
            return out;
        }

        List<String> lines = unfold(text);
        Map<String, String> cur = null;
        HashSet<String> seen = new HashSet<String>();

        for (int i = 0; i < lines.size(); i++) {
            String line = lines.get(i);
            if (line.equals("BEGIN:VEVENT")) {
                cur = new LinkedHashMap<String, String>();
                continue;
            }
            if (line.equals("END:VEVENT")) {
                if (cur != null) {
                    Event e = toEvent(cur);
                    if (e != null) {
                        String key = e.start + "|" + e.subject + "|" + e.room + "|"
                                + e.stream + "|" + e.teacher + "|" + e.type;
                        if (seen.add(key)) {
                            out.add(e);
                        }
                    }
                }
                cur = null;
                continue;
            }
            if (cur == null || line.isEmpty()) {
                continue;
            }
            int colon = line.indexOf(':');
            if (colon <= 0) {
                continue;
            }
            String name = line.substring(0, colon);
            String value = line.substring(colon + 1);
            int semi = name.indexOf(';');
            if (semi > 0) {
                name = name.substring(0, semi);
            }
            name = name.toUpperCase(Locale.ROOT);
            // значения могут занимать несколько строк, но мы уже развернули их
            if (!cur.containsKey(name)) {
                cur.put(name, value);
            } else {
                cur.put(name, cur.get(name) + value);
            }
        }

        Collections.sort(out, new Comparator<Event>() {
            public int compare(Event a, Event b) {
                if (a.start < b.start) return -1;
                if (a.start > b.start) return 1;
                return a.pair - b.pair;
            }
        });
        return out;
    }

    /** Склеиваем «сложенные» строки (продолжение начинается с пробела или табуляции). */
    private static List<String> unfold(String text) {
        String[] raw = text.replace("\r\n", "\n").replace('\r', '\n').split("\n", -1);
        List<String> lines = new ArrayList<String>(raw.length);
        for (int i = 0; i < raw.length; i++) {
            String l = raw[i];
            if (l.length() > 0 && (l.charAt(0) == ' ' || l.charAt(0) == '\t') && !lines.isEmpty()) {
                int last = lines.size() - 1;
                lines.set(last, lines.get(last) + l.substring(1));
            } else {
                lines.add(l);
            }
        }
        return lines;
    }

    private static Event toEvent(Map<String, String> p) {
        Long start = parseDate(p.get("DTSTART"));
        if (start == null) {
            return null;
        }
        Long end = parseDate(p.get("DTEND"));
        Event e = new Event();
        String uid = p.get("UID");
        e.sourceId = uid == null ? "" : uid;
        if (!e.sourceId.isEmpty() && p.containsKey("RECURRENCE-ID")) {
            e.sourceId += "\\n" + p.get("RECURRENCE-ID");
        }
        e.start = start;
        e.end = end != null ? end : start + 95L * 60L * 1000L;

        String summary = unescape(p.get("SUMMARY"));
        String location = unescape(p.get("LOCATION"));
        String desc = unescape(p.get("DESCRIPTION"));

        e.subject = summary;
        e.room = location;

        if (desc != null && desc.length() > 0) {
            String[] d = desc.split("\n", -1);
            if (d.length >= 6) {
                e.pair = leadingInt(d[0]);
                e.stream = stripStreamPrefix(d[1]);
                if (d[2].trim().length() > 0) e.subject = d[2].trim();
                e.type = d[3].trim();
                e.teacher = d[4].trim();
                if (d[5].trim().length() > 0) e.room = d[5].trim();
            } else if (d.length >= 4) {
                e.pair = leadingInt(d[0]);
                e.stream = stripStreamPrefix(d[1]);
                e.type = d[2].trim();
                e.teacher = d[3].trim();
            } else {
                e.type = desc.trim();
            }
        }
        e.lang = Lang.detect(e.subject, e.stream);
        return e;
    }

    /**
     * Оставляем «сырой» вид: "Г: 111621", "п: 111621_1", "П: Немецкий язык: ...".
     * Префикс важен: Г — вся группа, п — подгруппа, П — поток.
     */
    private static String stripStreamPrefix(String s) {
        if (s == null) {
            return "";
        }
        return s.trim();
    }

    private static int leadingInt(String s) {
        if (s == null) {
            return 0;
        }
        int i = 0;
        while (i < s.length() && !Character.isDigit(s.charAt(i))) {
            i++;
        }
        int j = i;
        while (j < s.length() && Character.isDigit(s.charAt(j))) {
            j++;
        }
        if (j == i) {
            return 0;
        }
        try {
            return Integer.parseInt(s.substring(i, j));
        } catch (NumberFormatException ex) {
            return 0;
        }
    }

    private static Long parseDate(String v) {
        if (v == null) {
            return null;
        }
        String s = v.trim();
        if (s.length() == 0) {
            return null;
        }
        try {
            if (s.endsWith("Z")) {
                SimpleDateFormat f = new SimpleDateFormat("yyyyMMdd'T'HHmmss'Z'", Locale.ROOT);
                f.setTimeZone(TimeZone.getTimeZone("UTC"));
                ParsePosition pp = new ParsePosition(0);
                java.util.Date d = f.parse(s, pp);
                return d == null ? null : d.getTime();
            }
            if (s.length() == 8) { // только дата, без времени
                SimpleDateFormat f = new SimpleDateFormat("yyyyMMdd", Locale.ROOT);
                f.setTimeZone(TimeZone.getTimeZone("Europe/Moscow"));
                ParsePosition pp = new ParsePosition(0);
                java.util.Date d = f.parse(s, pp);
                return d == null ? null : d.getTime() + 9L * 3600L * 1000L; // ~09:00 по умолчанию
            }
            SimpleDateFormat f = new SimpleDateFormat("yyyyMMdd'T'HHmmss", Locale.ROOT);
            f.setTimeZone(TimeZone.getTimeZone("Europe/Moscow"));
            ParsePosition pp = new ParsePosition(0);
            java.util.Date d = f.parse(s, pp);
            return d == null ? null : d.getTime();
        } catch (Exception ex) {
            return null;
        }
    }

    private static String unescape(String v) {
        if (v == null) {
            return "";
        }
        return v.replace("\\n", "\n")
                .replace("\\N", "\n")
                .replace("\\,", ",")
                .replace("\\;", ";")
                .replace("\\\\", "\\");
    }
}
