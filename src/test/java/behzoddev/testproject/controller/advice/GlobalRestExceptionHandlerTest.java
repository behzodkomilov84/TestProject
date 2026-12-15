package behzoddev.testproject.controller.advice;

import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.converter.HttpMessageNotWritableException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;
import org.slf4j.MDC;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.NoSuchElementException;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Haqiqiy production bug: kursni o'chirishga urinilganda chiqqan xom SQL
 * xatosi ("could not execute statement [Cannot delete or update a parent
 * row...]") foydalanuvchiga to'g'ridan-to'g'ri ko'rsatilib qolgan edi —
 * endi DataIntegrityViolationException tushunarli xabar bilan 409'ga
 * aylantiriladi.
 */
class GlobalRestExceptionHandlerTest {

    private final GlobalRestExceptionHandler handler = new GlobalRestExceptionHandler();

    @Test
    void handleDataIntegrityViolation_returnsConflictWithFriendlyMessage() {
        DataIntegrityViolationException ex = new DataIntegrityViolationException(
                "could not execute statement [Cannot delete or update a parent row: "
                        + "a foreign key constraint fails]");

        ResponseEntity<Map<String, String>> response = handler.handleDataIntegrityViolation(ex);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsKey("error");
        // Xom SQL matni emas, tushunarli xabar bo'lishi kerak.
        assertThat(response.getBody().get("error")).doesNotContain("could not execute statement");
    }

    // Haqiqiy production bug: bo'lim nomi ustun uzunligidan (avval 200
    // belgi) oshib ketganda "Data truncation" xatosi chiqardi, lekin
    // FK xatolariga mo'ljallangan "bog'liq ma'lumotlar mavjud" xabari
    // bilan chalg'ituvchi tarzda qaytarilardi.
    @Test
    void handleDataIntegrityViolation_dataTruncation_returnsBadRequestWithAccurateMessage() {
        DataIntegrityViolationException ex = new DataIntegrityViolationException(
                "could not execute statement [Data truncation: Data too long for column 'title' at row 1]");

        ResponseEntity<Map<String, String>> response = handler.handleDataIntegrityViolation(ex);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody().get("error")).doesNotContain("bog'liq ma'lumotlar");
        assertThat(response.getBody().get("error")).contains("uzun");
    }

    @Test
    void handleAccessDenied_returnsForbidden() {
        ResponseEntity<Map<String, String>> response =
                handler.handleAccessDenied(new AccessDeniedException("⛔ Ruxsat yo'q"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        assertThat(response.getBody().get("error")).isEqualTo("⛔ Ruxsat yo'q");
    }

    @Test
    void handleNotFound_returns404WithEmptyBody() {
        ResponseEntity<Void> response = handler.handleNotFound(new NoSuchElementException("topilmadi"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    // HAQIQIY TOPILGAN BUG (foydalanuvchi so'rovi, 2026-09-19): oldin bu
    // pastdagi umumiy Exception.class handleriga tushib, 404 o'rniga
    // noto'g'ri 400 qaytarardi va ERROR darajasida (Sentry'ga yuboriladigan)
    // log yozardi — brauzerning avtomatik /favicon.ico so'rovi kabi oddiy
    // holatlar uchun ham.
    @Test
    void handleNoResourceFound_returns404() {
        NoResourceFoundException ex = new NoResourceFoundException(HttpMethod.GET, "favicon.ico", "/favicon.ico");

        ResponseEntity<Void> response = handler.handleNoResourceFound(ex);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
    }

    @Test
    void handleResponseStatus_preservesStatusAndReason() {
        ResponseStatusException ex = new ResponseStatusException(HttpStatus.CONFLICT, "band");

        ResponseEntity<Map<String, String>> response = handler.handleResponseStatus(ex);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody().get("error")).isEqualTo("band");
    }

    @Test
    void handleAnyException_returnsBadRequestWithMessage() {
        ResponseEntity<Map<String, String>> response =
                handler.handleAnyException(new IllegalArgumentException("❌noto'g'ri"));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody().get("error")).isEqualTo("❌noto'g'ri");
    }

    // Sentry (2026-12-05..12): biznes-validatsiya xatolari ERROR emas —
    // lekin frontend kutgan 400 va aynan shu xabar saqlanadi.
    @Test
    void handleIllegalArgument_returnsBadRequestWithSameMessage() {
        ResponseEntity<Map<String, String>> response =
                handler.handleIllegalArgument(new IllegalArgumentException("❌ Bu fanda hali 5 ta mavzu bor — avval ularni o'chiring."));

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
        assertThat(response.getBody().get("error")).isEqualTo("❌ Bu fanda hali 5 ta mavzu bor — avval ularni o'chiring.");
    }

    // Sentry (2026-12-05..12): noto'g'ri metod 400 emas, 405 + Allow.
    @Test
    void handleMethodNotSupported_returns405WithAllowHeader() {
        HttpRequestMethodNotSupportedException ex =
                new HttpRequestMethodNotSupportedException("POST", List.of("GET"));
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/some/page");

        ResponseEntity<Map<String, String>> response = handler.handleMethodNotSupported(ex, request);

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.METHOD_NOT_ALLOWED);
        assertThat(response.getHeaders().getFirst(HttpHeaders.ALLOW)).contains("GET");
        assertThat(MDC.get(GlobalRestExceptionHandler.MDC_REQUEST_PATH)).isNull();
    }

    @Test
    void handleResponseWriteFailure_brokenPipe_returnsNothing() {
        HttpMessageNotWritableException ex = new HttpMessageNotWritableException(
                "Could not write JSON: ServletOutputStream failed to write: java.io.IOException: Broken pipe",
                new IOException("ServletOutputStream failed to write", new IOException("Broken pipe")));

        assertThat(handler.handleResponseWriteFailure(ex)).isNull();
    }

    @Test
    void handleResponseWriteFailure_realSerializationError_stillReported() {
        HttpMessageNotWritableException ex = new HttpMessageNotWritableException(
                "Could not write JSON: infinite recursion", new IOException("Infinite recursion"));

        ResponseEntity<Map<String, String>> response = handler.handleResponseWriteFailure(ex);

        assertThat(response).isNotNull();
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
    }

    // So'rov manzili Sentry tegi uchun MDC'ga qo'yiladi va log'dan keyin
    // tozalanadi (boshqa so'rovlarga "oqib" o'tmasligi kerak).
    @Test
    void handleAnyException_withRequest_stillReturns400AndCleansMdc() {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", "/courses/5");
        request.setQueryString("token=secret");
        RequestContextHolder.setRequestAttributes(new ServletRequestAttributes(request));
        try {
            ResponseEntity<Map<String, String>> response =
                    handler.handleAnyException(new IllegalStateException("kutilmagan"));

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(MDC.get(GlobalRestExceptionHandler.MDC_REQUEST_PATH)).isNull();
            assertThat(MDC.get(GlobalRestExceptionHandler.MDC_REQUEST_METHOD)).isNull();
        } finally {
            RequestContextHolder.resetRequestAttributes();
        }
    }
}
