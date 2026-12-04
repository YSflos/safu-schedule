package ru.narfu.ruz.next;

/**
 * Одно занятие из расписания.
 */
public final class Event {

    public long start;      // начало, millis (UTC)
    public long end;        // конец, millis (UTC)
    public int pair;        // номер пары, 0 — если не указан (например, зачёт)
    public String subject = "";
    public String type = "";
    public String teacher = "";
    public String room = "";
    public String stream = "";   // поток / подгруппа, напр. "111621_1"
    public String lang;          // "ru" / "en" / "de" для языковых занятий, иначе null

    String sourceId = "";

    String scheduleKey() {
        return start + "\t" + end + "\t" + pair + "\t" + subject + "\t" + type
                + "\t" + teacher + "\t" + room + "\t" + stream;
    }

    public boolean isExamLike() {
        String t = type == null ? "" : type.toLowerCase();
        return t.contains("зачёт") || t.contains("зачет")
                || t.contains("экзамен") || t.contains("дифференц");
    }
}
