package ru.narfu.ruz.next;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.List;

public final class Snapshot {
    public static void main(String[] args) throws Exception {
        Path destination = Path.of(args[0]);
        List<Event> engineering = read(Path.of(args[1]));
        List<Event> oil = read(Path.of(args[2]));
        StringBuilder json = new StringBuilder("{\"groups\":{\"111621\":");
        appendEvents(json, engineering);
        json.append(",\"111619\":");
        appendEvents(json, oil);
        json.append("},\"syncedAt\":").append(quote(Instant.now().toString())).append("}\n");
        Files.createDirectories(destination.toAbsolutePath().getParent());
        Files.writeString(destination, json, StandardCharsets.UTF_8);
        System.out.printf("Snapshot ready: 111621 = %d, 111619 = %d%n", engineering.size(), oil.size());
    }

    private static List<Event> read(Path path) throws IOException {
        String calendar = Files.readString(path, StandardCharsets.UTF_8).replaceFirst("^\uFEFF", "").trim();
        if (!calendar.startsWith("BEGIN:VCALENDAR") || !calendar.endsWith("END:VCALENDAR")) {
            throw new IOException("Unexpected calendar response");
        }
        List<Event> events = ICalParser.parse(calendar);
        if (events.isEmpty() && calendar.contains("BEGIN:VEVENT")) {
            throw new IOException("Calendar events could not be parsed");
        }
        return events;
    }

    private static void appendEvents(StringBuilder json, List<Event> events) {
        json.append('[');
        for (int index = 0; index < events.size(); index++) {
            Event event = events.get(index);
            if (index > 0) json.append(',');
            json.append("{\"start\":").append(event.start)
                    .append(",\"end\":").append(event.end)
                    .append(",\"pair\":").append(event.pair)
                    .append(",\"subject\":").append(quote(event.subject))
                    .append(",\"type\":").append(quote(event.type))
                    .append(",\"room\":").append(quote(event.room))
                    .append(",\"teacher\":").append(quote(event.teacher))
                    .append(",\"stream\":").append(quote(event.stream))
                    .append(",\"lang\":").append(quote(event.lang)).append('}');
        }
        json.append(']');
    }

    private static String quote(String value) {
        if (value == null) return "null";
        StringBuilder result = new StringBuilder("\"");
        for (int index = 0; index < value.length(); index++) {
            char ch = value.charAt(index);
            if (ch == '"' || ch == '\\') result.append('\\').append(ch);
            else if (ch < ' ') result.append(String.format("\\u%04x", (int) ch));
            else result.append(ch);
        }
        return result.append('"').toString();
    }
}
