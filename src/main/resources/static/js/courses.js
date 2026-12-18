const ROLE = document.body.dataset.role;
// OWNER barcha kurslarni, ADMIN esa faqat o'zi yaratgan kurslarni
// boshqara oladi — ikkalasi ham "+ Yangi kurs yaratish" VA "+ Yangi
// Yo'nalish" tugmalarini ko'rishi kerak (foydalanuvchi so'rovi bo'yicha,
// 2026-09-04 — Yo'nalish CRUD huquqi kurs yaratish bilan bir xil).
const CAN_CREATE_COURSE = ROLE === "ROLE_OWNER" || ROLE === "ROLE_ADMIN";

let allCourses = [];
let allFields = [];

// Brauzerning o'z "Fayl tanlash" tugmasi (native <input type="file">)
// TILGA (masalan ruscha "Выберите файл") qarab chiqadi va matnini
// o'zgartirib bo'lmaydi — shu sabab ".file-picker-input" bilan
// ko'rinmas qilib, o'rniga o'zbekcha tugma + shu funksiya orqali
// tanlangan fayl nomi ko'rsatiladi (foydalanuvchi so'rovi, 2026-09-07:
// "выберите файлни ўзбекча қил").
function updateFilePickerName(input, spanId) {
    const span = document.getElementById(spanId);
    if (!span) return;
    span.textContent = (input.files && input.files[0]) ? input.files[0].name : "Fayl tanlanmagan";
}
// Qaysi Yo'nalishlar ochiq (bir nechtasi bir vaqtda ochiq turishi mumkin).
const expandedFieldKeys = new Set();


// Kurs sahifasidan (courseDetail.html) "← Kurs yo'nalishlari" bosilganda "?focus=<id>"
// beriladi — shu Kursning Yo'nalish qutisi avtomatik ochiladi va o'sha
// kartaga skroll qilinadi (science.js#focusId bilan bir xil g'oya — aks
// holda "orqaga" bosilganda foydalanuvchi qaysi Yo'nalish ichida
// ekanini qayta qidirishga majbur bo'lardi).
let focusCourseId = Number(new URLSearchParams(window.location.search).get("focus")) || null;

// Klaviatura navigatsiyasi (←/→/↑/↓/Home/End/Ctrl+↑/↓) va o'ng tugma
// bilan belgilash uchun — courseDetail.js#selectedSectionId bilan bir
// xil g'oya (foydalanuvchi so'rovi, 2026-09-05: "navigatsiyani kurslarning
// barcha iyerarxiyasiga qo'sh"). ".course-card.selected" CSS klassi
// orqali ko'rsatiladi — brauzerning standart :focus halqasiga emas.
let selectedCourseId = null;

// Sahifa birinchi ochilganda "?focus=<id>" bo'lsa — o'sha kursga bir
// martalik tanlov/scroll qo'yiladi (courseDetail.js#pendingFocusApplied
// bilan bir xil g'oya). "?focus=" bo'lmasa — ILGARI birinchi Yo'nalishning
// birinchi kursi default tanlanardi, lekin bu Yo'nalish guruhini
// majburan ochib yuborardi (haqiqiy foydalanuvchi shikoyati, 2026-09-08:
// guruhlar "berk" turishi kerak bo'lsa ham birinchisi ochiq chiqardi) —
// courseDetail.js#selectFirstCardByDefault bilan bir xil sabab bilan
// olib tashlandi.

document.addEventListener("DOMContentLoaded", () => {
    if (CAN_CREATE_COURSE) {
        document.querySelectorAll(".owner-only-el").forEach(el => el.style.display = "");
        refreshCourseTrashBadge();
    }
    loadCourses();
});

// Badge'ni (".notif-badge" — navbar.js#refreshUnreadCount bilan bir xil
// uslub) sonini yangilaydi — 0 bo'lsa yashiradi.
function refreshCourseTrashBadge() {
    fetch("/api/courses/deleted")
        .then(r => r.ok ? r.json() : [])
        .then(items => {
            const badge = document.getElementById("courseTrashBadge");
            if (!badge) return;
            if (items.length > 0) {
                badge.style.display = "inline-flex";
                badge.textContent = items.length > 99 ? "99+" : items.length;
            } else {
                badge.style.display = "none";
            }
        })
        .catch(err => console.error(err));
}

// Kurslar (Bo'limlar) VA Yo'nalishlar BIRGALIKDA yuklanadi — bo'sh
// (hali hech qanday kursi yo'q) Yo'nalish ham katalogda ko'rinishi kerak
// (faqat kurslar ro'yxatidan Yo'nalish ro'yxatini "chiqarib olish"
// bo'lmaydi, chunki bo'sh Yo'nalish hech qaysi kursda uchramaydi).
function loadCourses() {
    Promise.all([
        fetch("/api/courses").then(r => r.ok ? r.json() : []),
        fetch("/api/course-fields").then(r => r.ok ? r.json() : [])
    ])
        .then(([courses, fields]) => {
            allCourses = courses;
            allFields = fields;
            renderCatalogFilters();
            renderGroupedCourses();
        })
        .catch(err => {
            console.error(err);
            document.getElementById("coursesGrid").innerHTML =
                `<div class="courses-empty">Kurslarni yuklashda xatolik</div>`;
        });
}

// allCourses'ni Yo'nalish (field) bo'yicha guruhlab, tartib bo'yicha
// saralab qaytaradi — courseDetail.js#getSortedChapterGroups bilan bir
// xil andoza. "none" — hali hech qanday Yo'nalishga biriktirilmagan
// (eski, migratsiyadan oldingi) kurslar uchun psevdo-guruh.
function getSortedFieldGroups() {
    const groups = new Map();
    // AVVAL — BARCHA Yo'nalishlar (bo'sh bo'lsa ham) qo'shiladi, shu
    // bilan hali kursi yo'q Yo'nalish ham katalogda ko'rinadi.
    for (const f of allFields) {
        groups.set(String(f.id), {
            key: String(f.id), fieldId: f.id, name: f.name, orderIndex: f.orderIndex,
            // Yo'nalishni yaratgan admin (yoki OWNER) — ✏️/🗑️ tugmalarini
            // ko'rsatish/yashirish uchun (foydalanuvchi so'rovi, 2026-09-08).
            canManage: f.canManage !== false,
            items: []
        });
    }

    for (const c of allCourses) {
        const key = c.fieldId != null ? String(c.fieldId) : "none";
        if (!groups.has(key)) {
            groups.set(key, {
                key,
                fieldId: c.fieldId,
                name: c.fieldId != null ? c.fieldName : "— Yo'nalishsiz kurslar —",
                orderIndex: c.fieldId != null ? Number.MAX_SAFE_INTEGER - 1 : Number.MAX_SAFE_INTEGER,
                items: []
            });
        }
        groups.get(key).items.push(c);
    }

    // Har bir guruh ICHIDA ham kurslar o'z order_index'i bo'yicha
    // saralanadi (moveCourse shu tartibni ⬆⬇ orqali o'zgartiradi) —
    // orderIndex bo'lmagan (eski, hali migratsiya qilinmagan) kurslar
    // oxiriga suriladi.
    const withOrder = c => c.orderIndex != null ? c.orderIndex : Number.MAX_SAFE_INTEGER;
    for (const g of groups.values()) {
        g.items.sort((a, b) => withOrder(a) - withOrder(b));
    }

    return [...groups.values()].sort((a, b) => a.orderIndex - b.orderIndex);
}


// ---- Qidiruv va sinf filtri (foydalanuvchi so'rovi, 2026-12-19) ----
// searchQuery — normallashtirilgan matn; gradeFilter — sinf raqami yoki null.
let searchQuery = "";
let gradeFilter = null;

// Kichik harf, defis/apostrof/bo'shliqlarsiz — "10 sinf" va "10-sinf",
// "o'quvchi" va "oquvchi" bir xil topilsin.
function normalizeForSearch(s) {
    return String(s || "").toLowerCase().replace(/[-\u2010'\u2019`\u02bb\u02bc\s]/g, "");
}

// Sinf kurs nomidagi "N-sinf"dan olinadi (masalan "10-sinf algebra").
function courseGrade(c) {
    const m = /(\d{1,2})\s*-?\s*sinf/i.exec(c.title || "");
    return m ? Number(m[1]) : null;
}

function isFiltering() {
    return searchQuery !== "" || gradeFilter != null;
}

function courseMatchesFilter(c) {
    if (gradeFilter != null && courseGrade(c) !== gradeFilter) return false;
    if (searchQuery === "") return true;
    const hay = normalizeForSearch(`${c.title} ${c.fieldName || ""} ${c.authorName || ""} ${c.description || ""}`);
    return hay.includes(searchQuery);
}

// Ko'rinib turgan Yo'nalish/kurslar — filtr yoqilgan bo'lsa faqat mos
// kelganlar. Klaviatura navigatsiyasi ham shu ro'yxatdan foydalanadi.
// (Tartibni o'zgartirish — moveCourse/moveField — TO'LIQ ro'yxat bilan
// ishlaydi, shu sabab filtr paytida ⬆⬇ tugmalari yashiriladi.)
function getVisibleGroups() {
    const groups = getSortedFieldGroups();
    if (!isFiltering()) return groups;
    return groups
        .map(g => ({ ...g, items: g.items.filter(courseMatchesFilter) }))
        .filter(g => g.items.length > 0);
}

function renderCatalogFilters() {
    const box = document.getElementById("catalogChips");
    if (!box) return;
    const grades = [...new Set(allCourses.map(courseGrade).filter(g => g != null))].sort((a, b) => a - b);
    if (grades.length === 0) {
        box.innerHTML = "";
        return;
    }
    box.innerHTML =
        `<button class="catalog-chip ${gradeFilter == null ? "active" : ""}" onclick="setGradeFilter(null)">Hammasi</button>` +
        grades.map(g => `<button class="catalog-chip ${gradeFilter === g ? "active" : ""}" onclick="setGradeFilter(${g})">${g}-sinf</button>`).join("");
}

function onCatalogSearchInput(value) {
    searchQuery = normalizeForSearch(value);
    renderGroupedCourses();
}

// Faol sinf tugmasini qayta bosish — filtrni o'chiradi.
function setGradeFilter(grade) {
    gradeFilter = (grade == null || gradeFilter === grade) ? null : grade;
    renderCatalogFilters();
    renderGroupedCourses();
}

function clearCatalogFilters() {
    searchQuery = "";
    gradeFilter = null;
    const input = document.getElementById("catalogSearch");
    if (input) input.value = "";
    renderCatalogFilters();
    renderGroupedCourses();
}
// ========================================================================
//     IKKI PANELLI KATALOG (foydalanuvchi so'rovi, 2026-12-19:
//     "ekranni ikkiga bo'lib yonma-yon, chapda kurslarning ro'yxati, uni
//     tanlasa, o'ng tomonida katta kartochka — darslik")
// ========================================================================
// CHAP panel (#coursesGrid) — Yo'nalishlar (yig'iladigan) va ichida ixcham
// kurs qatorlari. O'NG panel (#courseDetailPane) — tanlangan kursning
// katta kartochkasi (muqova, tavsif, statistika, "Kursni ochish" va
// mavjud bo'lsa "📕 Darslik (PDF)"). Kursga o'tish endi qatorni bosganda
// EMAS — o'ng kartochkadagi tugma (yoki Enter) orqali.

// Katalog balandligini ekranning HAQIQIY bo'sh joyiga moslaydi: panel
// tepasidan oyna pastigacha (foydalanuvchi shikoyati, 2026-12-19: pastda
// bo'sh joy qolyapti). Navbar balandligi, brauzer masshtabi, planshet/noutbuk
// — hammasida to'g'ri ishlashi uchun CSS calc() o'rniga o'lchab hisoblanadi.
// Tor ekranda (<=900px) panellar ustma-ust — balandlik CSS'ga qaytariladi.
function fitCatalogHeight() {
    const el = document.querySelector(".catalog-split");
    if (!el) return;
    if (window.matchMedia("(max-width: 900px)").matches) {
        el.style.height = "";
        return;
    }
    const top = el.getBoundingClientRect().top + window.scrollY;
    el.style.height = Math.max(380, window.innerHeight - top - 16) + "px";
}

window.addEventListener("resize", fitCatalogHeight);
window.addEventListener("load", fitCatalogHeight);
document.addEventListener("DOMContentLoaded", fitCatalogHeight);

function renderGroupedCourses() {
    const list = document.getElementById("coursesGrid");
    const groups = getVisibleGroups();

    if (groups.length === 0) {
        list.innerHTML = isFiltering()
            ? `<div class="courses-empty">Hech narsa topilmadi.<br><button class="catalog-clear-btn" onclick="clearCatalogFilters()">Filtrni tozalash</button></div>`
            : `<div class="courses-empty">Hali Yo'nalishlar yo'q</div>`;
        renderCourseDetail();
        return;
    }

    // "?focus=<id>" (kurs sahifasidan qaytish yoki to'g'ridan-to'g'ri
    // havola): o'sha kursning Yo'nalishi ochiladi va kurs tanlanadi.
    let pulseId = null;
    if (focusCourseId != null) {
        const focusGroup = groups.find(g => g.items.some(c => c.id === focusCourseId));
        if (focusGroup) {
            expandedFieldKeys.add(focusGroup.key);
            selectedCourseId = focusCourseId;
            pulseId = focusCourseId;
        }
        focusCourseId = null; // faqat BIRINCHI render'da
    }

    // ⬆⬇ tugmalari uchun HAQIQIY (filtrlanmagan) tartib kerak.
    const realFieldGroups = getSortedFieldGroups().filter(g => g.fieldId != null);
    list.innerHTML = groups.map(g => renderFieldSection(g, realFieldGroups)).join("");
    renderCourseDetail();
    fitCatalogHeight();

    if (pulseId != null) {
        const row = document.getElementById(`course-card-${pulseId}`);
        if (row) {
            row.scrollIntoView({ block: "center" });
            row.classList.add("catalog-course-row-focused");
            setTimeout(() => row.classList.remove("catalog-course-row-focused"), 1500);
        }
    }
}

// Yo'nalishni ochish/yopish — oddiy: holatni almashtirib qayta chizadi.
function toggleFieldBox(key) {
    if (expandedFieldKeys.has(key)) {
        expandedFieldKeys.delete(key);
    } else {
        expandedFieldKeys.add(key);
    }
    renderGroupedCourses();
}

function renderFieldSection(group, realFieldGroups) {
    // Filtr yoqilganda mos kelgan Yo'nalishlar avtomatik ochiq ko'rsatiladi.
    const isExpanded = isFiltering() || expandedFieldKeys.has(group.key);

    // Boshqaruv tugmalari — faqat OWNER/ADMIN'ga va faqat HAQIQIY
    // Yo'nalishlarda (psevdo-guruh "— Yo'nalishsiz kurslar —"da emas);
    // ✏️/🗑️ esa yana shu Yo'nalishni boshqara olsa (canManage).
    let toolsHtml = "";
    if (CAN_CREATE_COURSE && group.fieldId != null) {
        const canManageField = group.canManage !== false;
        const pos = realFieldGroups.findIndex(g => g.fieldId === group.fieldId);
        const showMove = realFieldGroups.length > 1 && !isFiltering();
        toolsHtml = `
            <div class="catalog-field-tools" onclick="event.stopPropagation()">
                <button class="catalog-tool-btn primary" onclick="openCreateCourseForm(${group.fieldId})" title="Bu Yo'nalishga kurs qo'shish">➕</button>
                ${showMove ? `
                <button class="catalog-tool-btn" onclick="moveField(${group.fieldId}, -1)" ${pos <= 0 ? "disabled" : ""} title="Yo'nalishni yuqoriga surish">⬆</button>
                <button class="catalog-tool-btn" onclick="moveField(${group.fieldId}, 1)" ${pos === realFieldGroups.length - 1 ? "disabled" : ""} title="Yo'nalishni pastga surish">⬇</button>` : ""}
                ${canManageField ? `
                <button class="catalog-tool-btn" onclick="renameFieldPrompt(${group.fieldId})" title="Yo'nalish nomini tahrirlash">✏️</button>
                <button class="catalog-tool-btn danger" onclick="deleteFieldPrompt(${group.fieldId}, ${JSON.stringify(group.name).replace(/"/g, "&quot;")})" title="Yo'nalishni o'chirish (faqat bo'sh bo'lsa)">🗑️</button>` : ""}
            </div>`;
    }

    let bodyHtml = "";
    if (isExpanded) {
        bodyHtml = group.items.length
            ? `<ul class="catalog-course-list">${group.items.map((c, idx) => renderCourseRow(c, idx, group.items.length, group.fieldId)).join("")}</ul>`
            : `<div class="catalog-field-empty">Bu Yo'nalishda hali kurs yo'q</div>`;
    }

    return `
        <section class="catalog-field ${isExpanded ? "open" : ""}">
            <div class="catalog-field-head">
                <button class="catalog-field-toggle" onclick="toggleFieldBox('${group.key}')" aria-expanded="${isExpanded}" title="${isExpanded ? "Yig'ish" : "Ochish"}">
                    <span class="catalog-chevron">▸</span>
                    <span class="catalog-field-name">🧭 ${escapeHtml(group.name)}</span>
                    <span class="catalog-field-count">${group.items.length}</span>
                </button>
                ${toolsHtml}
            </div>
            ${bodyHtml}
        </section>
    `;
}

// Kurs holati nishoni (qoralama / bepul / obuna bor / obuna kerak) —
// ham chap qatorda (qisqa), ham o'ng kartochkada (to'liq) ishlatiladi.
function courseBadgeHtml(c) {
    if (!c.published) {
        return `<span class="course-badge draft">Qoralama</span>`;
    }
    if (c.free) {
        return `<span class="course-badge free">🆓 Bepul</span>`;
    }
    if (c.subscribed) {
        return `<span class="course-badge subscribed">✅ Obuna bor</span>`;
    }
    // c.price — 1 OYLIK narx (courseDetail.js'dagi bilan bir xil).
    const priceText = c.price ? ` — 1 oyga ${formatPrice(c.price)} so'm` : "";
    return `<span class="course-badge locked">🔒 Obuna kerak${priceText}</span>`;
}

// Chap panelda IXCHAM qator: kichik muqova + nom + qisqa ma'lumot.
function renderCourseRow(c, idx, total, fieldId) {
    let moveBtnsHtml = "";
    if (CAN_CREATE_COURSE && fieldId != null && total > 1 && !isFiltering()) {
        moveBtnsHtml = `
            <div class="catalog-row-actions" onclick="event.stopPropagation()">
                <button class="catalog-tool-btn small" onclick="moveCourse(${c.id}, -1, ${fieldId})" ${idx === 0 ? "disabled" : ""} title="Yuqoriga">⬆</button>
                <button class="catalog-tool-btn small" onclick="moveCourse(${c.id}, 1, ${fieldId})" ${idx === total - 1 ? "disabled" : ""} title="Pastga">⬇</button>
            </div>`;
    }

    const thumb = c.coverImageUrl
        ? `<img class="catalog-thumb" src="${c.coverImageUrl}" alt="" loading="lazy">`
        : `<div class="catalog-thumb"></div>`;

    return `
        <li>
            <div class="catalog-course-row ${c.id === selectedCourseId ? "selected" : ""}" id="course-card-${c.id}" tabindex="0" role="button"
                 onclick="selectCourseCard(${c.id}, { showDetail: true })"
                 onkeydown="onCourseCardKeyDown(event, ${c.id})">
                ${thumb}
                <div class="catalog-row-main">
                    <div class="catalog-row-title">${escapeHtml(c.title)}</div>
                    <div class="catalog-row-meta">${c.sectionCount} ta dars ${courseBadgeHtml(c).replace("course-badge", "course-badge mini").replace(/ — 1 oyga[^<]*/, "")}</div>
                </div>
                ${moveBtnsHtml}
            </div>
        </li>
    `;
}

// O'ng panel: tanlangan kursning KATTA kartochkasi.
function renderCourseDetail() {
    const pane = document.getElementById("courseDetailPane");
    if (!pane) return;
    pane.scrollTop = 0; // yangi kurs tanlanganda kartochka tepasidan boshlansin

    const c = allCourses.find(x => x.id === selectedCourseId);
    if (!c) {
        pane.innerHTML = `
            <div class="catalog-detail-empty">
                <div class="catalog-detail-empty-icon">📚</div>
                <h2>Kursni tanlang</h2>
                <p>Chap tomondagi ro'yxatdan kursni bosing — bu yerda uning darsligi, tavsifi va tugmalari ko'rinadi.</p>
            </div>`;
        return;
    }

    const textbookUrl = (typeof TEXTBOOK_BY_COURSE !== "undefined") ? TEXTBOOK_BY_COURSE[c.id] : null;
    const cover = c.coverImageUrl
        ? `<img class="catalog-detail-cover" src="${c.coverImageUrl}" alt="">`
        : `<div class="catalog-detail-cover"></div>`;
    const author = c.authorName
        ? `<p class="catalog-detail-author">✍️ Muallif: ${escapeHtml(c.authorName)}</p>`
        : "";
    const fieldTag = c.fieldName
        ? `<span class="catalog-detail-field">🧭 ${escapeHtml(c.fieldName)}</span>`
        : "";
    const textbookBtn = textbookUrl
        ? `<a class="catalog-pdf-btn" href="${textbookUrl}" target="_blank" rel="noopener">📕 Darslik (PDF)</a>`
        : "";

    pane.innerHTML = `
        <article class="catalog-detail-card">
            ${cover}
            <div class="catalog-detail-body">
                <div class="catalog-detail-tags">${fieldTag}${courseBadgeHtml(c)}</div>
                <h2 class="catalog-detail-title">${escapeHtml(c.title)}</h2>
                ${author}
                <div class="catalog-detail-actions">
                    <a class="catalog-open-btn" href="/courses/${c.id}">📖 Kursni ochish</a>
                    ${textbookBtn}
                </div>
                <div class="catalog-stats">
                    <div class="catalog-stat"><b>${c.chapterCount}</b><span>mavzu</span></div>
                    <div class="catalog-stat"><b>${c.sectionCount}</b><span>dars</span></div>
                    <div class="catalog-stat"><b>${c.testCount}</b><span>test</span></div>
                </div>
                <p class="catalog-detail-desc">${escapeHtml(c.description || "Bu kurs uchun tavsif hali kiritilmagan.")}</p>
            </div>
        </article>
    `;
}

// Qatorni "tanlangan" qiladi va o'ng kartochkani yangilaydi
// (courseDetail.js#selectCard bilan bir xil g'oya). Qator yopiq
// Yo'nalish ichida bo'lsa — avval Yo'nalish ochiladi.
function selectCourseCard(courseId, { scroll = false, showDetail = false } = {}) {
    selectedCourseId = courseId;

    let el = document.getElementById(`course-card-${courseId}`);
    if (!el) {
        const c = allCourses.find(x => x.id === courseId);
        if (c) {
            expandedFieldKeys.add(c.fieldId != null ? String(c.fieldId) : "none");
            renderGroupedCourses();
            el = document.getElementById(`course-card-${courseId}`);
        }
    } else {
        document.querySelectorAll(".catalog-course-row.selected").forEach(x => x.classList.remove("selected"));
        el.classList.add("selected");
        renderCourseDetail();
    }

    if (el) {
        el.focus({ preventScroll: true });
        if (scroll) el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }

    // Havola yangilanadi — sahifani qayta yuklash/ulashish/"orqaga"
    // qaytganda shu kurs yana tanlangan bo'ladi.
    history.replaceState(null, "", `/courses?focus=${courseId}`);

    // Tor ekranda (panellar ustma-ust) kartochka ro'yxat tagida qoladi —
    // bosilganda unga o'tkazamiz.
    if (showDetail && window.matchMedia("(max-width: 900px)").matches) {
        document.getElementById("courseDetailPane")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
}

// ↑/↓ (va ←/→) — bitta Yo'nalish ICHIDA kursdan-kursga.
function moveCourseSelection(courseId, dir) {
    const groups = getVisibleGroups();
    const group = groups.find(g => g.items.some(c => c.id === courseId));
    if (!group) return;

    const newIdx = group.items.findIndex(c => c.id === courseId) + dir;
    if (newIdx < 0 || newIdx >= group.items.length) return;

    selectCourseCard(group.items[newIdx].id, { scroll: true });
}

// Ctrl+↑ / Ctrl+↓ — Yo'nalishlar ORASIDA (bo'sh Yo'nalishlar o'tkazib yuboriladi).
function moveToAdjacentField(courseId, dir) {
    const groups = getVisibleGroups();
    const idx = groups.findIndex(g => g.items.some(c => c.id === courseId));
    if (idx === -1) return;

    let newIdx = idx + dir;
    while (newIdx >= 0 && newIdx < groups.length && groups[newIdx].items.length === 0) {
        newIdx += dir;
    }
    if (newIdx < 0 || newIdx >= groups.length) return;

    selectCourseCard(groups[newIdx].items[0].id, { scroll: true });
}

// Home/End — joriy Yo'nalishning birinchi/oxirgi kursiga.
function moveCourseToFirst(courseId) {
    const group = getVisibleGroups().find(g => g.items.some(c => c.id === courseId));
    if (!group || group.items.length === 0) return;
    selectCourseCard(group.items[0].id, { scroll: true });
}

function moveCourseToLast(courseId) {
    const group = getVisibleGroups().find(g => g.items.some(c => c.id === courseId));
    if (!group || group.items.length === 0) return;
    selectCourseCard(group.items[group.items.length - 1].id, { scroll: true });
}

// Enter — tanlangan kursga "kirish".
function openSelectedCourseCard(courseId) {
    location.href = `/courses/${courseId}`;
}

function onCourseCardKeyDown(event, courseId) {
    switch (event.key) {
        case "ArrowRight":
        case "ArrowDown":
            event.preventDefault();
            if (event.ctrlKey || event.metaKey) moveToAdjacentField(courseId, 1);
            else moveCourseSelection(courseId, 1);
            break;
        case "ArrowLeft":
        case "ArrowUp":
            event.preventDefault();
            if (event.ctrlKey || event.metaKey) moveToAdjacentField(courseId, -1);
            else moveCourseSelection(courseId, -1);
            break;
        case "Home":
            event.preventDefault();
            moveCourseToFirst(courseId);
            break;
        case "End":
            event.preventDefault();
            moveCourseToLast(courseId);
            break;
        case "Enter":
            event.preventDefault();
            openSelectedCourseCard(courseId);
            break;
    }
}

// "⬆⬇" bosilganda — client tomonda joy almashtirib DARHOL qayta chizadi,
// so'ng serverga (fieldId ICHIDA TO'LIQ ID ro'yxati) yuboradi — moveField
// bilan bir xil andoza (foydalanuvchi so'rovi, 2026-09-05).
async function moveCourse(courseId, direction, fieldId) {
    const groups = getSortedFieldGroups();
    const group = groups.find(g => g.fieldId === fieldId);
    if (!group) return;

    const pos = group.items.findIndex(c => c.id === courseId);
    const newPos = pos + direction;
    if (pos < 0 || newPos < 0 || newPos >= group.items.length) return;

    [group.items[pos], group.items[newPos]] = [group.items[newPos], group.items[pos]];
    const orderedIds = group.items.map(c => c.id);

    // allCourses'ni ham shu tartibga moslab qo'yamiz — aks holda keyingi
    // getSortedFieldGroups() eski (server) tartibdan qayta boshlagan
    // bo'lardi (render() chaqirilguncha).
    orderedIds.forEach((id, idx) => {
        const course = allCourses.find(c => c.id === id);
        if (course) course.orderIndex = idx + 1;
    });
    renderGroupedCourses();

    try {
        const res = await fetch(`/api/courses/reorder?fieldId=${fieldId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(orderedIds)
        });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            showAlertModal(data.error || "Tartibni o'zgartirishda xatolik");
            await loadCourses();
        }
        // Muvaffaqiyatli bo'lsa — hech narsa ko'rsatilmaydi (moveField bilan
        // bir xil andoza, courses.js'da toast-container yo'q).
    } catch (err) {
        console.error(err);
        showAlertModal("Tarmoq xatoligi");
        await loadCourses();
    }
}

function escapeHtml(text) {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
}

// "150000" -> "150 000" — minglik ajratkichi doim bo'shliq bo'lishi uchun
// (toLocaleString brauzer/OS lokaliga qarab boshqa belgi ishlatishi mumkin).
function formatPrice(price) {
    return String(Math.round(Number(price))).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

/* ===== OWNER/ADMIN: Yo'nalish CRUD ===== */

// Ilgari inline forma (#createFieldForm) edi — endi science-fields.js bilan
// bir xil andoza: showPromptModal (sayt bo'ylab BARCHA prompt() o'rniga
// ishlatiladigan, markazlashtirilgan modal) orqali (foydalanuvchi so'rovi,
// 2026-09-05).
async function submitCreateField() {
    const name = await showPromptModal("Yangi Yo'nalish nomi:", "");
    if (name == null) return; // bekor qilindi
    if (!name.trim()) {
        showAlertModal("❌ Yo'nalish nomini kiriting");
        return;
    }

    try {
        const res = await fetch("/api/course-fields", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: name.trim() })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showAlertModal(data.error || "Yo'nalish yaratishda xatolik");
            return;
        }

        loadCourses();
    } catch (err) {
        console.error(err);
        showAlertModal("Tarmoq xatoligi");
    }
}

async function renameFieldPrompt(fieldId) {
    const field = allFields.find(f => f.id === fieldId);
    const newName = await showPromptModal("Yangi Yo'nalish nomi:", field ? field.name : "");
    if (newName == null) return; // bekor qilindi
    if (!newName.trim()) {
        showAlertModal("❌ Yo'nalish nomi bo'sh bo'lishi mumkin emas");
        return;
    }

    try {
        const res = await fetch(`/api/course-fields/${fieldId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: newName.trim() })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showAlertModal(data.error || "Nomini o'zgartirishda xatolik");
            return;
        }
        loadCourses();
    } catch (err) {
        console.error(err);
        showAlertModal("Tarmoq xatoligi");
    }
}

async function deleteFieldPrompt(fieldId, fieldName) {
    if (!await showConfirmModal(`"${fieldName}" Yo'nalishini o'chirmoqchimisiz?\n\n(Faqat bo'sh — hech qanday kursi yo'q Yo'nalishni o'chirish mumkin.)`, { danger: true })) return;

    try {
        const res = await fetch(`/api/course-fields/${fieldId}`, { method: "DELETE" });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            showAlertModal(data.error || "O'chirishda xatolik");
            return;
        }
        loadCourses();
    } catch (err) {
        console.error(err);
        showAlertModal("Tarmoq xatoligi");
    }
}

// "⬆⬇" — Yo'nalish "box"ini boshqa Yo'nalish bilan o'rin almashtiradi
// (CourseFieldService.reorderFields — TO'LIQ ID ro'yxati kutiladi).
async function moveField(fieldId, direction) {
    const realFields = [...allFields].sort((a, b) => a.orderIndex - b.orderIndex);
    const pos = realFields.findIndex(f => f.id === fieldId);
    const newPos = pos + direction;
    if (newPos < 0 || newPos >= realFields.length) return;

    [realFields[pos], realFields[newPos]] = [realFields[newPos], realFields[pos]];
    const orderedIds = realFields.map(f => f.id);

    try {
        const res = await fetch("/api/course-fields/reorder", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(orderedIds)
        });
        if (!res.ok) {
            const data = await res.json().catch(() => ({}));
            showAlertModal(data.error || "Tartibni o'zgartirishda xatolik");
            return;
        }
        loadCourses();
    } catch (err) {
        console.error(err);
        showAlertModal("Tarmoq xatoligi");
    }
}

/* ===== OWNER/ADMIN: kurs (Bo'lim) yaratish ===== */

// fieldId — qaysi Yo'nalish qutisining ➕ tugmasi bosilgan bo'lsa, o'sha
// select'da OLDINDAN tanlangan holda ochiladi (foydalanuvchi so'rovi,
// 2026-09-05: global "+ Yangi kurs" o'rniga har bir Yo'nalishning o'z
// tugmasi — science.js#addToGroup bilan bir xil g'oya).
function openCreateCourseForm(fieldId) {
    document.getElementById("createCourseForm").classList.add("show");
    onNewCourseFreeToggle();
    populateNewCourseFieldSelect();
    if (fieldId != null) {
        document.getElementById("newCourseField").value = String(fieldId);
    }
}

function closeCreateCourseForm() {
    document.getElementById("createCourseForm").classList.remove("show");
}

// Yangi kurs qaysi Yo'nalishga tegishli — MAJBURIY (foydalanuvchi
// so'rovi bo'yicha, 2026-09-04).
function populateNewCourseFieldSelect() {
    const select = document.getElementById("newCourseField");
    select.innerHTML = `<option value="">--Yo'nalishni tanlang--</option>` +
        allFields.map(f => `<option value="${f.id}">${escapeHtml(f.name)}</option>`).join("");
}

// "🆓 Bepul kurs" belgilansa — narx maydoni keraksiz, yashiriladi.
function onNewCourseFreeToggle() {
    const free = document.getElementById("newCourseFree").checked;
    document.getElementById("newCoursePriceField").style.display = free ? "none" : "block";
}

async function submitCreateCourse() {
    const title = document.getElementById("newCourseTitle").value.trim();
    const description = document.getElementById("newCourseDescription").value.trim();
    const fieldId = document.getElementById("newCourseField").value;
    const fileInput = document.getElementById("newCourseCoverFile");

    if (!title) {
        showAlertModal("❌ Kurs nomini kiriting");
        return;
    }
    if (!fieldId) {
        showAlertModal("❌ Yo'nalishni tanlang");
        return;
    }

    let coverImageUrl = null;

    try {
        if (fileInput.files[0]) {
            document.getElementById("newCourseCoverStatus").textContent = "Yuklanmoqda...";
            const formData = new FormData();
            formData.append("image", fileInput.files[0]);
            const uploadRes = await fetch("/api/courses/upload-cover", { method: "POST", body: formData });
            const uploadData = await uploadRes.json().catch(() => ({}));
            if (!uploadRes.ok) {
                showAlertModal(uploadData.error || "Rasm yuklashda xatolik");
                return;
            }
            coverImageUrl = uploadData.url;
        }

        const free = document.getElementById("newCourseFree").checked;
        const priceValue = document.getElementById("newCoursePrice").value;
        const price = !free && priceValue ? Number(priceValue) : null;
        // Darslar ochilish tartibi (foydalanuvchi so'rovi, 2026-09-07) —
        // bepul/pullik kursdan qat'i nazar.
        const sequentialUnlock = document.querySelector('input[name="newCourseUnlockMode"]:checked').value === "sequential";

        const res = await fetch("/api/courses", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ title, description, coverImageUrl, published: false, free, price, fieldId: Number(fieldId), sequentialUnlock })
        });

        const data = await res.json().catch(() => ({}));

        if (!res.ok) {
            showAlertModal(data.error || "Kurs yaratishda xatolik");
            return;
        }

        location.href = "/courses/" + data.id;
    } catch (err) {
        console.error(err);
        showAlertModal("Tarmoq xatoligi");
    }
}
