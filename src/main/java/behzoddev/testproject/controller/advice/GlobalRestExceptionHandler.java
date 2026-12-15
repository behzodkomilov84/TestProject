package behzoddev.testproject.controller.advice;

import jakarta.servlet.http.HttpServletRequest;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotWritableException;
import org.slf4j.MDC;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.context.request.RequestAttributes;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.io.IOException;
import java.util.Map;
import java.util.NoSuchElementException;

/**
 * Yagona global REST xato ishlovchisi.
 * <p>
 * Ilgari bu vazifani ikkita alohida @RestControllerAdvice bajarardi:
 * bittasi har qanday Exception'ni 400'ga aylantirar edi (shu jumladan
 * AccessDeniedException'ni ham — natijada frontend kutgan 403 status kodi
 * hech qachon kelmasdi), ikkinchisi esa faqat NoSuchElementException uchun
 * 404 qaytarardi. Ikkalasi shu yerga birlashtirildi.
 */
@Slf4j
@RestControllerAdvice
public class GlobalRestExceptionHandler {

    // Servis darajasida ResponseStatusException bilan otilgan xatolar —
    // status kodi va sababi shu bo'yicha saqlanadi (masalan 409 CONFLICT).
    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> handleResponseStatus(ResponseStatusException ex) {
        String message = ex.getReason() != null ? ex.getReason() : ex.getMessage();
        return ResponseEntity.status(ex.getStatusCode()).body(Map.of("error", message));
    }

    // Ruxsat yo'q — 403 (ilgari bu ham umumiy 400'ga tushib ketardi)
    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, String>> handleAccessDenied(AccessDeniedException ex) {
        log.warn("Access denied: {}", ex.getMessage());
        return ResponseEntity.status(HttpStatus.FORBIDDEN)
                .body(Map.of("error", ex.getMessage()));
    }

    // Topilmadi — 404
    @ExceptionHandler(NoSuchElementException.class)
    public ResponseEntity<Void> handleNotFound(NoSuchElementException ex) {
        return ResponseEntity.notFound().build();
    }

    // Mavjud bo'lmagan statik fayl (masalan brauzer avtomatik so'raydigan
    // /favicon.ico) — HAQIQIY TOPILGAN BUG (foydalanuvchi so'rovi,
    // 2026-09-19): bu xato oldin pastdagi umumiy Exception.class handleriga
    // tushib ketardi — 404 o'rniga noto'g'ri 400 qaytarardi VA ERROR
    // darajasida log yozardi, bu esa Sentry'ga HAR bir tashrifchining
    // brauzeri yuborgan /favicon.ico so'rovini "xato" sifatida yuborardi.
    @ExceptionHandler(NoResourceFoundException.class)
    public ResponseEntity<Void> handleNoResourceFound(NoResourceFoundException ex) {
        return ResponseEntity.notFound().build();
    }

    // Ma'lumotlar bazasidagi cheklov buzilishi — ikki xil bo'lishi mumkin:
    // 1) foreign key/unique (masalan bog'liq yozuvlari bor ota-obyektni
    //    o'chirishga urinish) — "bog'liq ma'lumotlar mavjud" to'g'ri.
    // 2) "Data truncation" (qiymat ustun uzunligidan oshib ketgan) — bu
    //    holatda "bog'liq ma'lumotlar mavjud" xabari MUTLAQO NOTO'G'RI va
    //    chalg'ituvchi edi (haqiqiy production bug: bo'lim nomini
    //    tahrirlashda uzun nom kiritilganda shu noto'g'ri xabar chiqardi).
    // Xom SQL xato matnini to'g'ridan-to'g'ri foydalanuvchiga ko'rsatish
    // o'rniga, har biriga mos tushunarli xabar bilan qaytariladi.
    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<Map<String, String>> handleDataIntegrityViolation(DataIntegrityViolationException ex) {
        log.warn("Ma'lumotlar bazasi cheklovi buzildi: {}", ex.getMessage());

        String rootMessage = ex.getMostSpecificCause() != null ? ex.getMostSpecificCause().getMessage() : "";
        if (rootMessage != null && rootMessage.toLowerCase().contains("data truncation")) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                    .body(Map.of("error", "❌Kiritilgan matn juda uzun — qisqartirib qayta kiriting."));
        }

        return ResponseEntity.status(HttpStatus.CONFLICT)
                .body(Map.of("error", "Bu amalni bajarib bo'lmadi — bog'liq ma'lumotlar mavjud."));
    }

    // Multipart (fayl yuklash) so'rovlarida past darajadagi (Spring/Tomcat)
    // texnik xatolar — masalan "Failed to parse multipart servlet request"
    // (foydalanuvchi so'rovi, 2026-09-10: shunga o'xshash xabarlar
    // TUSHUNARLI TILDA berilsin). Bularning aksariyati so'rov hajmi
    // sozlangan chegaradan (application.yaml'dagi max-file-size/
    // max-request-size, YOKI nginx'dagi client_max_body_size) oshib
    // ketganda yuz beradi — MaxUploadSizeExceededException aniq shu
    // holat, umumiy MultipartException esa boshqa (masalan noto'g'ri
    // shakllangan so'rov) holatlarni ham qamrab oladi. Ikkalasi ham xom
    // ingliz-texnik matn o'rniga bitta tushunarli o'zbekcha xabar bilan
    // almashtiriladi — bu handler pastdagi umumiy Exception.class'dan
    // OLDIN turadi (Spring eng mos handler'ni o'zi tanlaydi, lekin
    // o'qish qulayligi uchun mantiqiy tartibda joylashtirilgan).
    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<Map<String, String>> handleMultipartException(MultipartException ex) {
        // To'liq stek (sabab zanjiri bilan) — haqiqiy sabab ko'pincha
        // "Failed to parse multipart servlet request" xabarining o'zida
        // KO'RINMAYDI (masalan 2026-09-10'da real sabab Tomcat
        // connector'ining "max-http-form-post-size"i — bosh xabar
        // umuman shuni aytmasdi, faqat to'liq stek orqali topildi).
        log.warn("Multipart so'rovni qayta ishlashda xatolik: {}", ex.getMessage(), ex);
        // DIQQAT: frontend (courseDetail.js#showBulkImportResult) bu
        // xabarga o'zi "❌ " prefiksini qo'shadi — shu sabab bu yerda
        // QAYTA qo'shilmaydi (aks holda "❌ ❌ ..." bo'lib ikki marta
        // chiqib qolardi — haqiqiy topilgan bug).
        String message = (ex instanceof MaxUploadSizeExceededException)
                ? "Yuklangan fayllar hajmi ruxsat etilgan chegaradan katta. Fayllar sonini yoki hajmini kamaytirib qayta urinib ko'ring."
                : "Fayllarni yuklashda xatolik yuz berdi (so'rov noto'g'ri shakllangan yoki internet aloqasi uzilib qolgan bo'lishi mumkin). Qayta urinib ko'ring.";
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", message));
    }

    // Biznes-validatsiya xatolari (masalan "❌ Bu fanda hali N ta mavzu bor —
    // avval ularni o'chiring", "❌Dars bu kursga tegishli emas"). Bular
    // kutilgan holatlar — foydalanuvchiga aynan shu xabar va 400 qaytadi
    // (frontend shu formatni kutadi), lekin ERROR emas, WARN darajasida
    // yoziladi. HAQIQIY TOPILGAN MUAMMO (Sentry haftalik hisoboti,
    // 2026-12-05..12): umumiy Exception.class handleri bularni ERROR
    // darajasida yozgani uchun har biri Sentry'ga "xato" bo'lib tushardi
    // (o'sha haftadagi 24 hodisaning 8 tasi shular edi).
    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleIllegalArgument(IllegalArgumentException ex) {
        log.warn("Validatsiya xatosi: {}", ex.getMessage());
        return ResponseEntity.badRequest().body(Map.of("error", String.valueOf(ex.getMessage())));
    }

    // Noto'g'ri HTTP metod (masalan GET'ga mo'ljallangan manzilga POST) —
    // to'g'ri javob 405 (Allow sarlavhasi bilan), 400 emas. Bunday so'rovlarni
    // ko'pincha botlar/skanerlar yuboradi, shuning uchun odatda WARN
    // darajasida, qaysi manzilga kelgani bilan yoziladi (hozircha
    // vaqtincha ERROR — pastdagi REPORT_METHOD_NOT_ALLOWED_TO_SENTRY).
    // HAQIQIY TOPILGAN MUAMMO
    // (Sentry, 2026-12-05..12): bu bitta muammo 24 hodisaning 13 tasi edi.
    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<Map<String, String>> handleMethodNotSupported(HttpRequestMethodNotSupportedException ex,
                                                                        HttpServletRequest request) {
        String path = request != null ? request.getRequestURI() : "?";
        if (REPORT_METHOD_NOT_ALLOWED_TO_SENTRY) {
            // VAQTINCHALIK (2026-12-15): JAVA-18 qaysi manzilga POST
            // kelayotganini Sentry'da ko'rish uchun ERROR (Sentry'ga) +
            // request_method/request_path teglari. Manzil topilgach
            // REPORT_METHOD_NOT_ALLOWED_TO_SENTRY = false qilinsin.
            withRequestMdc(request, () ->
                    log.error("Qo'llab-quvvatlanmaydigan HTTP metod: {} {}", ex.getMethod(), path));
        } else {
            log.warn("Qo'llab-quvvatlanmaydigan HTTP metod: {} {}", ex.getMethod(), path);
        }
        return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
                .headers(ex.getHeaders())
                .body(Map.of("error", String.valueOf(ex.getMessage())));
    }

    // Foydalanuvchi javob kelguncha sahifani yopgan / aloqa uzilgan
    // ("Broken pipe") — bu server xatosi emas, javobni yozishning iloji
    // ham yo'q. Shu sabab faqat DEBUG darajasida yoziladi va hech narsa
    // qaytarilmaydi. Haqiqiy serializatsiya xatosi (aloqa uzilmagan)
    // bo'lsa — avvalgidek umumiy handler'ga topshiriladi.
    @ExceptionHandler({HttpMessageNotWritableException.class, AsyncRequestNotUsableException.class})
    public ResponseEntity<Map<String, String>> handleResponseWriteFailure(Exception ex) {
        if (ex instanceof AsyncRequestNotUsableException || isClientDisconnect(ex)) {
            log.debug("Mijoz aloqani uzdi, javob yozilmadi: {}", ex.getMessage());
            return null;
        }
        return handleAnyException(ex);
    }

    static boolean isClientDisconnect(Throwable ex) {
        Throwable t = ex;
        int depth = 0;
        while (t != null && depth++ < 10) {
            // Jackson 2'ning JsonMappingException'i ham IOException — shu
            // sabab har qanday IOException emas, faqat aloqa uzilishiga xos
            // holatlar tan olinadi (haqiqiy serializatsiya xatosi yashirin
            // qolmasligi uchun).
            if (t instanceof AsyncRequestNotUsableException
                    || t.getClass().getSimpleName().equals("ClientAbortException")) {
                return true;
            }
            if (t instanceof IOException && t.getMessage() != null) {
                String msg = t.getMessage().toLowerCase();
                if (msg.contains("broken pipe") || msg.contains("connection reset")) {
                    return true;
                }
            }
            t = t.getCause();
        }
        return false;
    }

    // Qolgan barcha xatolar (biznes-validatsiya RuntimeException'lari va h.k.)
    // Loyihaning ko'p joyida (masalan users.js, teacher.js) frontend shu
    // {"error": "..."} formatini va aynan shu xabar matnini kutadi, shuning
    // uchun mavjud xulq-atvor saqlab qolindi — faqat endi har bir xato
    // log'ga ham yoziladi, shunda kutilmagan (masalan NPE) xatolarni
    // production'da ko'rish mumkin bo'ladi.
    @ExceptionHandler(Exception.class)
    public ResponseEntity<Map<String, String>> handleAnyException(Exception ex) {
        // So'rov metodi va manzili (query string, header va body'siz) MDC
        // orqali log'ga qo'shiladi — SentryAppender ularni hodisaga
        // "request_method"/"request_path" teglari sifatida biriktiradi
        // (logback-spring.xml, contextTag). Ilgari Sentry'da xato qaysi
        // manzilda chiqqani umuman ko'rinmasdi (masalan JAVA-18).
        HttpServletRequest request = currentRequest();
        withRequestMdc(request, () -> {
            if (request != null) {
                log.error("So'rovni bajarishda xatolik ({} {}): {}", request.getMethod(), request.getRequestURI(),
                        ex.getMessage(), ex);
            } else {
                log.error("So'rovni bajarishda xatolik: {}", ex.getMessage(), ex);
            }
        });
        return ResponseEntity.badRequest().body(Map.of("error", String.valueOf(ex.getMessage())));
    }

    static final String MDC_REQUEST_METHOD = "request_method";
    static final String MDC_REQUEST_PATH = "request_path";

    // VAQTINCHALIK: true — noto'g'ri HTTP metod (405) Sentry'ga ERROR bo'lib
    // boradi (JAVA-18 manzilini topish uchun). Keyin false qilinsin.
    static final boolean REPORT_METHOD_NOT_ALLOWED_TO_SENTRY = true;

    private static void withRequestMdc(HttpServletRequest request, Runnable logCall) {
        if (request != null) {
            MDC.put(MDC_REQUEST_METHOD, request.getMethod());
            MDC.put(MDC_REQUEST_PATH, request.getRequestURI());
        }
        try {
            logCall.run();
        } finally {
            MDC.remove(MDC_REQUEST_METHOD);
            MDC.remove(MDC_REQUEST_PATH);
        }
    }

    private static HttpServletRequest currentRequest() {
        RequestAttributes attrs = RequestContextHolder.getRequestAttributes();
        return (attrs instanceof ServletRequestAttributes servletAttrs) ? servletAttrs.getRequest() : null;
    }
}
