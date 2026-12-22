package com.qpwflshclub.formal_club.social.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.qpwflshclub.formal_club.User.pojo.Teacher;
import com.qpwflshclub.formal_club.User.pojo.UserBase;
import com.qpwflshclub.formal_club.User.repository.TeacherRepository;
import com.qpwflshclub.formal_club.social.service.SchoolAccounts;
import java.io.IOException;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

@Service
public class TeacherDayGifts {

    private final Path file;
    private final TeacherRepository teachers;
    private final Set<String> recipients;
    private final ObjectMapper json = new ObjectMapper();

    /** 本地不连数据库运行时设 club.teacher-day-gifts.distribute-on-startup=false 跳过启动时查教师表。 */
    @Value("${club.teacher-day-gifts.distribute-on-startup:true}")
    private boolean distributeOnStartup = true;

    public TeacherDayGifts(
        @Value("${club.teacher-day-file:./data/accounts/teacher-day-2026.json}") String path,
        TeacherRepository teachers
    ) throws IOException {
        this.file = Path.of(path).toAbsolutePath();
        this.teachers = teachers;
        recipients = Files.exists(file)
            ? json.readValue(
                  Files.readAllBytes(file),
                  new TypeReference<LinkedHashSet<String>>() {}
              )
            : new LinkedHashSet<>();
    }

    public static boolean celebration(LocalDate date) {
        return date.equals(LocalDate.of(2026, 9, 10));
    }

    public static boolean awardYear(LocalDate date) {
        return date.getYear() == 2026;
    }

    public boolean today() {
        return celebration(LocalDate.now(ZoneId.of("Asia/Shanghai")));
    }

    public boolean thisYear() {
        return awardYear(LocalDate.now(ZoneId.of("Asia/Shanghai")));
    }

    @EventListener(ApplicationReadyEvent.class)
    public synchronized void distribute() throws IOException {
        if (!distributeOnStartup || !thisYear()) return;
        Set<String> before = new LinkedHashSet<>(recipients);
        for (var teacher : teachers.findAll())
            recipients.add(SchoolAccounts.key(teacher.getEmail()));
        if (!before.equals(recipients)) try {
            persist();
        } catch (IOException e) {
            recipients.clear();
            recipients.addAll(before);
            throw e;
        }
    }

    public synchronized boolean awarded(UserBase user) {
        if (!(user instanceof Teacher)) return false;
        String id = SchoolAccounts.key(user.getEmail());
        if (!recipients.contains(id) && thisYear()) {
            recipients.add(id);
            try {
                persist();
            } catch (IOException e) {
                recipients.remove(id);
                throw new IllegalStateException("Unable to save teacher gift", e);
            }
        }
        return recipients.contains(id);
    }

    private void persist() throws IOException {
        Files.createDirectories(file.getParent());
        Path tmp = Files.createTempFile(file.getParent(), "teacher-gifts-", ".tmp");
        try {
            Files.write(tmp, json.writeValueAsBytes(recipients));
            Files.move(
                tmp,
                file,
                StandardCopyOption.ATOMIC_MOVE,
                StandardCopyOption.REPLACE_EXISTING
            );
        } finally {
            Files.deleteIfExists(tmp);
        }
    }

    public synchronized void removeAccount(String id) throws IOException {
        if (recipients.remove(id)) persist();
    }
}
