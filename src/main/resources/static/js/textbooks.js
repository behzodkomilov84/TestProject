// 📕 Darslik (PDF) — kurs ID'si -> darslik PDF manzili. IKKI sahifada
// ishlatiladi: dars sahifasi (courseSectionView.js — "📕 Darslik (PDF)"
// tugmasi) va kurslar katalogi (courses.js — o'ng tomondagi katta
// kartochka). Yangi kurs darsligi qo'shilganda FAQAT shu yerga bittadan
// qator qo'shiladi (ilgari courseSectionView.js ichida edi).
const TEXTBOOK_BY_COURSE = {
    11: "/docs/kimyo_7_uzb.pdf",
    13: "/docs/kimyo_8_uzb.pdf",
    14: "/docs/kimyo_9_uzb.pdf",
    15: "/docs/kimyo_10_uzb.pdf",
    16: "/docs/kimyo_11_uzb.pdf",
    // Biologiya kurslari (2026-11-29): 17 = 5-sinf biologiya (Pratov va b., 2020).
    17: "/docs/biologiya_5_uzb.pdf",
    // 18 = 9-sinf biologiya (Zikiryayev va b., 2019, "Sitologiya va genetika asoslari").
    18: "/docs/biologiya_9_uzb.pdf",
    // 19 = 10-sinf biologiya, 20 = 11-sinf biologiya (Sharq nashriyoti, 2017/2018).
    19: "/docs/biologiya_10_uzb.pdf",
    20: "/docs/biologiya_11_uzb.pdf",
    // 21 = 6-sinf biologiya ("Tabiiy fanlar 6"ning biologiya boblari), 22 = 8-sinf, 23 = 7-sinf (skaner PDF'lar).
    21: "/docs/biologiya_6_uzb.pdf",
    22: "/docs/biologiya_8_uzb.pdf",
    23: "/docs/biologiya_7_uzb.pdf",
    // Matematika (2026-12-11): 24 = 5-sinf (Aha! Matematika, 1- va 2-qism bitta PDFga birlashtirilgan),
    // 25 = 6-sinf (Aha! Matematika, I qism; II qism qo'shilganda PDF yangilanadi).
    24: "/docs/matematika_5_uzb.pdf",
    25: "/docs/matematika_6_uzb.pdf",
    // 26 = 7-sinf algebra (umumiy o'rta ta'lim maktablari uchun, Toshkent, 2022).
    26: "/docs/algebra_7_uzb.pdf"
};
