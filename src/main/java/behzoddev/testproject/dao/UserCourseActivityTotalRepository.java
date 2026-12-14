package behzoddev.testproject.dao;

import behzoddev.testproject.entity.UserCourseActivityTotal;
import behzoddev.testproject.entity.compositeKey.UserCourseActivityKey;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface UserCourseActivityTotalRepository extends JpaRepository<UserCourseActivityTotal, UserCourseActivityKey> {

    // UserActivityTotalRepository.addSeconds bilan bir xil g'oya —
    // MySQL upsert (qator mavjud bo'lmasa yaratadi, bo'lsa ustiga qo'shadi).
    //
    // HAQIQIY TOPILGAN BUG (Sentry JAVA-2C, 2026-12): foydalanuvchi kurs
    // sahifasida turgan paytda kurs butunlay o'chirilsa (permanentlyDelete),
    // xotiradagi shu kurs vaqti flush()'da FK xatosi berardi va butun
    // flush tranzaksiyasi (shu daqiqadagi BARCHA foydalanuvchilar vaqti)
    // bekor bo'lardi. Endi INSERT ... SELECT orqali faqat kurs VA
    // foydalanuvchi hali mavjud bo'lsa yoziladi, aks holda jim o'tkazib
    // yuboriladi.
    @Modifying
    @Query(value = "INSERT INTO user_course_activity_totals (user_id, course_id, total_seconds) " +
            "SELECT u.id, c.id, :delta FROM users u JOIN courses c ON c.id = :courseId WHERE u.id = :userId " +
            "ON DUPLICATE KEY UPDATE total_seconds = user_course_activity_totals.total_seconds + :delta", nativeQuery = true)
    void addSeconds(@Param("userId") Long userId, @Param("courseId") Long courseId, @Param("delta") long delta);

    // "/users" sahifasidagi "Oxirgi tashrif" oynasida — eng ko'p vaqt
    // ketgan kursdan boshlab ko'rsatish uchun.
    List<UserCourseActivityTotal> findById_UserIdOrderByTotalSecondsDesc(Long userId);
}
