package ru.narfu.ruz.next;

import java.util.Locale;

/**
 * Определение языка языковой пары.
 *
 * В фиде язык лежит в двух разных местах:
 *  - «Иностранный язык в профессиональной сфере (немецкий)» — в названии;
 *  - «Академическое письмо и выступление (на иностранном языке)» — только в потоке
 *    («П: Немецкий язык: …» / «п: 111621_англ» / «П: 111621_рус…»).
 *
 * Всё остальное (профильные предметы) возвращает null — такие пары фильтр не трогает.
 */
public final class Lang {

    public static final String RU = "ru";
    public static final String EN = "en";
    public static final String DE = "de";

    private Lang() {
    }

    public static String detect(String subject, String stream) {
        String s = subject == null ? "" : subject.toLowerCase(new Locale("ru", "RU"));
        String st = stream == null ? "" : stream.toLowerCase(new Locale("ru", "RU"));

        if (s.contains("немец")) return DE;
        if (s.contains("англ")) return EN;
        if (s.contains("русск")) return RU;

        if (st.contains("нем")) return DE;
        if (st.contains("англ")) return EN;
        if (st.contains("рус")) return RU;

        return null;
    }

    public static String zh(String code) {
        if (DE.equals(code)) return "德语";
        if (EN.equals(code)) return "英语";
        if (RU.equals(code)) return "俄语";
        return code;
    }

    public static String ru(String code) {
        if (DE.equals(code)) return "немецкий";
        if (EN.equals(code)) return "английский";
        if (RU.equals(code)) return "русский";
        return code;
    }
}
