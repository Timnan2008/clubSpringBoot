package com.qpwflshclub.formal_club.exhibition;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.qpwflshclub.formal_club.Clubs.pojo.Club;
import com.qpwflshclub.formal_club.Clubs.repository.ClubRepository;
import com.qpwflshclub.formal_club.User.pojo.Admin;
import com.qpwflshclub.formal_club.User.pojo.User;
import com.qpwflshclub.formal_club.User.pojo.Teacher;
import com.qpwflshclub.formal_club.User.service.IUserService;
import com.qpwflshclub.formal_club.exhibition.ExhibitionStore.Entry;
import com.qpwflshclub.formal_club.social.service.AccountProfiles;
import com.qpwflshclub.formal_club.config.StudentRoster;
import com.qpwflshclub.formal_club.social.service.SchoolAccounts;
import com.qpwflshclub.formal_club.workspace.service.WorkspaceAccess;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.nio.file.*;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.Executors;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.spring6.view.ThymeleafViewResolver;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

class ExhibitionTest {

    private static final Instant SUBMISSION_START = Instant.parse("2026-12-13T16:00:00Z");
    private static final Instant DEADLINE = Instant.parse("2026-12-28T16:00:00Z");
    private static final Instant VOTING_START = DEADLINE;
    private static final Instant VOTING_END = Instant.parse("2026-12-31T15:00:00Z");
    private Instant time = DEADLINE.minusSeconds(1);

    @TempDir
    Path directory;

    @Test
    void reviewProtectsCurrentVersionAndOnlyOneConcurrentVotePersists() throws Exception {
        var store = store();
        var first = entry(1);
        time = SUBMISSION_START.minusNanos(1);
        assertThrows(ResponseStatusException.class, () -> store.submit(first, time, true));
        time = SUBMISSION_START;
        var replacement = entry(1);
        var second = entry(2);
        store.submit(first, time, true);
        store.submit(second, time, true);
        store.submit(replacement, time, true);
        assertThrows(ResponseStatusException.class, () -> store.review(1, first.video(), true));
        store.review(1, replacement.video(), true);
        store.review(2, second.video(), true);
        time = VOTING_START;
        assertThrows(ResponseStatusException.class, () ->
            store.submit(first, DEADLINE.minusSeconds(1), true)
        );
        assertThrows(ResponseStatusException.class, () ->
            store.review(1, replacement.video(), false)
        );
        try (var pool = Executors.newFixedThreadPool(2)) {
            var one = pool.submit(() -> cast(store, 1));
            var two = pool.submit(() -> cast(store, 2));
            assertNotEquals(one.get(), two.get());
        }
        var reopened = store();
        var winner = reopened.read().votes().get("account");
        reopened.vote("account", winner);
        assertEquals(1, reopened.read().votes().size());
        time = VOTING_END;
        assertThrows(ResponseStatusException.class, () -> reopened.vote("another", winner));
    }

    @Test
    void pageRendersAllStagesAndUnapprovedMediaStaysPrivate() throws Exception {
        var store = store();
        var entry = entry(1);
        store.submit(entry, time, true);
        Files.writeString(store.video(entry.video()), "video");

        var admin = new Admin();
        admin.setEmail("admin@example.test");
        admin.setUsername("常云峰");
        var owner = new User();
        owner.setEmail("owner@example.test");
        owner.setUsername("常云峰");
        var student = new User();
        student.setEmail("student@example.test");
        student.setUsername("测试同学");
        var teacher = new Teacher();
        teacher.setEmail("teacher@example.test");
        var users = mock(IUserService.class);
        when(users.findByEmail(admin.getEmail())).thenReturn(admin);
        when(users.findByEmail(student.getEmail())).thenReturn(student);
        when(users.findByEmail(teacher.getEmail())).thenReturn(teacher);
        when(users.findByEmail(owner.getEmail())).thenReturn(owner);
        var accounts = spy(new SchoolAccounts(users, null, null, null, null));
        var studentKey = SchoolAccounts.key(student.getEmail());
        doReturn(student).when(accounts).find(studentKey);
        doReturn(Map.of(studentKey, new SchoolAccounts.Account(studentKey, "测试同学", "", "student")))
            .when(accounts).directory();
        var profiles = new AccountProfiles(directory.resolve("profiles.json").toString());
        profiles.register(student.getEmail(), "QA001", "", true, () -> true);
        var rosterPath = directory.resolve("roster.json");
        Files.writeString(rosterPath, """
            [{"studentNumber":"QA002","name":"未注册同学","nameEn":"","grade":"","classroom":""}]
            """);
        var roster = new StudentRoster(rosterPath.toString());
        var workspace = spy(new WorkspaceAccess(users, null));
        var club = new Club();
        club.setId(1);
        club.setClubName("社团一");
        doReturn(List.of(club)).when(workspace).clubs(admin);
        doReturn(List.of()).when(workspace).clubs(student);
        doReturn(List.of()).when(workspace).clubs(teacher);
        doReturn(List.of()).when(workspace).clubs(owner);

        var templates = new ClassLoaderTemplateResolver();
        templates.setPrefix("templates/");
        templates.setSuffix(".html");
        templates.setTemplateMode("HTML");
        templates.setCharacterEncoding("UTF-8");
        var engine = new SpringTemplateEngine();
        engine.setTemplateResolver(templates);
        var views = new ThymeleafViewResolver();
        views.setTemplateEngine(engine);
        views.setCharacterEncoding("UTF-8");
        var submissionClub = new Club();
        submissionClub.setId(2);
        submissionClub.setClubName("社团二");
        var clubs = mock(ClubRepository.class);
        when(clubs.findAll()).thenReturn(List.of(club, submissionClub));
        when(clubs.findById(2)).thenReturn(Optional.of(submissionClub));
        var mvc = MockMvcBuilders.standaloneSetup(
            new ExhibitionController(store, accounts, workspace, clubs, profiles, roster, SchoolAccounts.key(owner.getEmail()))
        )
            .setViewResolvers(views)
            .build();

        var adminSession = session(admin.getEmail());
        var ownerSession = session(owner.getEmail());
        var teacherSession = session(teacher.getEmail());
        var studentSession = session(student.getEmail());
        var page = "/page/club-exhibition";
        var video = page + "/video/" + entry.video();
        var home = page + "/home";

        time = SUBMISSION_START.minusNanos(1);
        mvc.perform(get(page).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("12 月 14 日开放投稿")))
            .andExpect(content().string(not(containsString("data-upload"))));
        time = SUBMISSION_START;

        mvc.perform(get(page))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("12 月 28 日当天仍可提交")))
            .andExpect(content().string(containsString("12 月 31 日 23:00")))
            .andExpect(content().string(containsString("WFL-crest.svg")))
            .andExpect(content().string(containsString("登录或注册")))
            .andExpect(content().string(containsString("next=%2Fpage%2Fclub-exhibition")))
            .andExpect(content().string(not(containsString("data-upload"))));
        mvc.perform(get(page).session(adminSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("审核通过")))
            .andExpect(content().string(not(containsString("结束作品提交"))));
        mvc.perform(post("/api/club-exhibition/phase").session(adminSession)
            .param("next", "REVIEW")).andExpect(status().isNotFound());
        mvc.perform(get(page).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("社团二")))
            .andExpect(content().string(containsString(">屋顶农场</option>")))
            .andExpect(content().string(containsString(">青源制造</option>")))
            .andExpect(content().string(not(containsString("submission-access-title"))));
        mvc.perform(
            post("/api/club-exhibition/submission")
                .session(studentSession)
                .header("X-Workspace-Token", "test")
                .header("X-Exhibition-Filename", "demo.mp4")
                .contentType("application/octet-stream")
                .param("club", "2")
                .content(new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'})
        )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.ok").value("true"))
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andExpect(jsonPath("$.file").value("demo.mp4"))
            .andExpect(jsonPath("$.message").value("作品已提交，等待审核"));
        var submission = store.read().entries().get(2);
        assertEquals(SchoolAccounts.key(student.getEmail()), submission.submitter());
        assertFalse(submission.approved());
        String submittedFile = page + "/file/" + submission.video();
        mvc.perform(get(submittedFile).session(studentSession)).andExpect(status().isNotFound());
        mvc.perform(get(submittedFile).session(teacherSession)).andExpect(status().isOk());
        mvc.perform(get(page).session(teacherSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("作品预览")))
            .andExpect(content().string(containsString(submittedFile)))
            .andExpect(content().string(not(containsString("/api/club-exhibition/review"))));
        mvc.perform(post("/api/club-exhibition/review")
            .session(teacherSession).header("X-Workspace-Token", "test")
            .param("club", "2").param("video", submission.video()).param("approve", "true"))
            .andExpect(status().isForbidden());
        mvc.perform(get(page).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("待审核")))
            .andExpect(content().string(not(containsString(submittedFile))));
        mvc.perform(get(video)).andExpect(status().isNotFound());
        mvc.perform(get(video).session(adminSession)).andExpect(status().isOk());
        mvc.perform(
            post("/api/club-exhibition/review")
                .session(studentSession)
                .header("X-Workspace-Token", "test")
                .param("club", "1")
                .param("video", entry.video())
                .param("approve", "true")
        ).andExpect(status().isForbidden());

        store.review(1, entry.video(), true);
        mvc.perform(get(video).session(studentSession)).andExpect(status().isNotFound());
        mvc.perform(get(video).session(teacherSession)).andExpect(status().isOk());
        mvc.perform(get(home).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(content().string(not(containsString("exhibition-gallery"))));
        mvc.perform(get(video)).andExpect(status().isNotFound());
        mvc.perform(post("/api/club-exhibition/vote")
            .session(studentSession).header("X-Workspace-Token", "test").param("club", "1"))
            .andExpect(status().isConflict());
        mvc.perform(get(video).session(ownerSession)).andExpect(status().isNotFound());
        mvc.perform(get(video).session(studentSession).param("download", "true"))
            .andExpect(status().isNotFound());
        mvc.perform(get(video).session(teacherSession).param("download", "true"))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Disposition", containsString("attachment")));
        var original = new Entry(3, "格式测试社团", "", "", UUID.randomUUID().toString(),
            false, ExhibitionFile.ORIGINAL, null, "original.exe");
        store.submit(original, time, true);
        Files.writeString(store.file(original.video(), original.fileFormat()), "original fixture");
        store.review(3, original.video(), true);
        String originalFile = page + "/file/" + original.video();
        time = VOTING_START;
        mvc.perform(get(home))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("登录校园账号后点赞")))
            .andExpect(content().string(containsString(entry.video())))
            .andExpect(content().string(not(containsString(submission.video()))));
        mvc.perform(get(submittedFile)).andExpect(status().isNotFound());
        mvc.perform(get(page).session(adminSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString(submittedFile)))
            .andExpect(content().string(containsString("action=\"/api/club-exhibition/review\"")));
        mvc.perform(post("/api/club-exhibition/review")
            .session(adminSession).header("X-Workspace-Token", "test")
            .param("club", "2").param("video", submission.video()).param("approve", "true"))
            .andExpect(status().isOk());
        mvc.perform(get(home).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString(page + "/work/" + submission.video())));
        mvc.perform(get(submittedFile).session(studentSession)).andExpect(status().isOk());
        mvc.perform(get(page).session(adminSession))
            .andExpect(status().isOk())
            .andExpect(content().string(not(containsString("action=\"/api/club-exhibition/review\""))));
        // 隐藏普通用户入口，并在 file/video 两个别名拦截直接下载请求。
        for (var ordinary : List.of(studentSession, ownerSession)) {
            mvc.perform(get(video).session(ordinary).param("download", "true"))
                .andExpect(status().isForbidden());
            mvc.perform(get(page + "/file/" + entry.video()).session(ordinary).param("download", "true"))
                .andExpect(status().isForbidden());
            mvc.perform(get(originalFile).session(ordinary))
                .andExpect(status().isForbidden());
            mvc.perform(get(home).session(ordinary))
                .andExpect(content().string(not(containsString("下载原文件"))))
                .andExpect(content().string(not(containsString("页面中显示的是压缩预览"))));
            mvc.perform(get(page + "/work/" + original.video()).session(ordinary))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("下载原文件"))));
        }
        mvc.perform(get(video).param("download", "true"))
            .andExpect(status().isForbidden());
        mvc.perform(get(originalFile)).andExpect(status().isForbidden());
        mvc.perform(get(home))
            .andExpect(content().string(not(containsString("下载原文件"))))
            .andExpect(content().string(not(containsString("页面中显示的是压缩预览"))));
        for (var privileged : List.of(adminSession, teacherSession)) {
            mvc.perform(get(video).session(privileged).param("download", "true"))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("attachment")));
            mvc.perform(get(originalFile).session(privileged))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", containsString("attachment")));
            mvc.perform(get(home).session(privileged))
                .andExpect(content().string(containsString("下载原文件")))
                .andExpect(content().string(containsString("页面中显示的是压缩预览")));
            mvc.perform(get(page + "/work/" + original.video()).session(privileged))
                .andExpect(content().string(containsString("下载原文件")));
        }
        mvc.perform(get(home).session(studentSession))
            .andExpect(content().string(containsString("nodownload")))
            .andExpect(content().string(containsString(page + "/work/" + original.video())));
        mvc.perform(get(page).session(teacherSession))
            .andExpect(content().string(containsString("下载作品")));
        mvc.perform(get(video).header("Range", "bytes=0-1")).andExpect(status().isPartialContent());
        mvc.perform(get(home).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString(">点赞</button>")));
        mvc.perform(
            post("/api/club-exhibition/vote").session(studentSession).param("club", "1")
        ).andExpect(status().isForbidden());
        mvc.perform(
            post("/api/club-exhibition/vote")
                .session(studentSession)
                .header("X-Workspace-Token", "test")
                .param("club", "1")
        ).andExpect(status().isOk());
        // 学生可以取消自己的点赞，取消后能重新点赞；仍然只能保留一票
        mvc.perform(get(home).session(studentSession))
            .andExpect(content().string(containsString("取消点赞")))
            .andExpect(content().string(containsString("/api/club-exhibition/vote/cancel")));
        mvc.perform(post("/api/club-exhibition/vote/cancel").session(studentSession))
            .andExpect(status().isForbidden());
        mvc.perform(
            post("/api/club-exhibition/vote")
                .session(studentSession)
                .header("X-Workspace-Token", "test")
                .param("club", "3")
        ).andExpect(status().isConflict());
        for (var privileged : List.of(adminSession, teacherSession)) {
            mvc.perform(post("/api/club-exhibition/vote/cancel").session(privileged)
                    .header("X-Workspace-Token", "test"))
                .andExpect(status().isForbidden());
        }
        mvc.perform(post("/api/club-exhibition/vote/cancel").session(studentSession)
                .header("X-Workspace-Token", "test"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.ok").value("true"));
        assertFalse(store.read().votes().containsKey(studentKey));
        mvc.perform(get(home).session(studentSession))
            .andExpect(content().string(containsString(">点赞</button>")))
            .andExpect(content().string(not(containsString("你已点赞"))));
        mvc.perform(post("/api/club-exhibition/vote/cancel").session(studentSession)
                .header("X-Workspace-Token", "test"))
            .andExpect(status().isConflict());
        mvc.perform(
            post("/api/club-exhibition/vote")
                .session(studentSession)
                .header("X-Workspace-Token", "test")
                .param("club", "1")
        ).andExpect(status().isOk());
        mvc.perform(get(page).session(ownerSession))
            .andExpect(status().isOk())
            .andExpect(header().string("Cache-Control", "no-store"))
            .andExpect(content().string(containsString("点赞明细 · 1 票")))
            .andExpect(content().string(containsString("QA001")))
            .andExpect(content().string(containsString("测试同学")));
        for (var other : List.of(adminSession, teacherSession, studentSession)) {
            mvc.perform(get(page).session(other))
                .andExpect(status().isOk())
                .andExpect(content().string(not(containsString("QA001"))))
                .andExpect(content().string(not(containsString("/manage/vote"))));
            mvc.perform(post("/api/club-exhibition/manage/vote/remove").session(other)
                .header("X-Workspace-Token", "test").param("club", "1").param("account", studentKey))
                .andExpect(status().isForbidden());
            mvc.perform(post("/api/club-exhibition/manage/vote/add").session(other)
                .header("X-Workspace-Token", "test").param("club", "1").param("studentNumber", "QA001"))
                .andExpect(status().isForbidden());
        }
        mvc.perform(post("/api/club-exhibition/manage/vote/remove").session(ownerSession)
            .param("club", "1").param("account", studentKey)).andExpect(status().isForbidden());
        mvc.perform(post("/api/club-exhibition/manage/vote/remove").session(ownerSession)
            .header("X-Workspace-Token", "test").param("club", "1").param("account", studentKey))
            .andExpect(status().isOk());
        mvc.perform(get(home).session(studentSession))
            .andExpect(content().string(containsString(">点赞</button>")))
            .andExpect(content().string(not(containsString("你已点赞"))));
        mvc.perform(post("/api/club-exhibition/manage/vote/add").session(ownerSession)
            .header("X-Workspace-Token", "test").param("club", "1").param("studentNumber", "qa001"))
            .andExpect(status().isOk());
        mvc.perform(get(home).session(studentSession))
            .andExpect(content().string(containsString("你已点赞")))
            .andExpect(content().string(not(containsString("QA001"))));
        assertEquals(2, store().read().adjustments().size());
        var addVote = "/api/club-exhibition/manage/vote/add";
        mvc.perform(post(addVote).session(ownerSession).header("X-Workspace-Token", "test")
            .param("club", "1").param("studentNumber", "QA999")).andExpect(status().isNotFound());
        for (String clubId : List.of("1", "1", "2")) {
            mvc.perform(post(addVote).session(ownerSession).header("X-Workspace-Token", "test")
                .param("club", clubId).param("studentNumber", "ｑａ００２"))
                .andExpect(clubId.equals("1") ? status().isOk() : status().isConflict());
        }
        assertEquals(2, store.read().votes().size());
        assertEquals(3, store.read().adjustments().size());
        mvc.perform(get(page).session(ownerSession))
            .andExpect(content().string(containsString("未注册同学")))
            .andExpect(content().string(containsString("QA002")));
        mvc.perform(get(page)).andExpect(content().string(not(containsString("QA002"))));

        var newcomer = new User();
        newcomer.setEmail("newcomer@example.test");
        when(users.findByEmail(newcomer.getEmail())).thenReturn(newcomer);
        profiles.register(newcomer.getEmail(), "QA002", "", true, () -> true);
        var newcomerSession = session(newcomer.getEmail());
        mvc.perform(get(home).session(newcomerSession))
            .andExpect(content().string(containsString("你已点赞")));
        mvc.perform(post("/api/club-exhibition/vote").session(newcomerSession)
            .header("X-Workspace-Token", "test").param("club", "2"))
            .andExpect(status().isConflict());
        mvc.perform(post("/api/club-exhibition/vote/cancel").session(newcomerSession)
            .header("X-Workspace-Token", "test")).andExpect(status().isOk());
        assertEquals(1, store.read().votes().size());
        time = VOTING_END.minusNanos(1);
        store.vote("last-eligible-account", 1);
        mvc.perform(get(home).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("你已点赞")))
            .andExpect(content().string(not(containsString("2 个赞"))));
        time = VOTING_END;
        mvc.perform(post("/api/club-exhibition/manage/vote/remove").session(ownerSession)
            .header("X-Workspace-Token", "test").param("club", "1").param("account", studentKey))
            .andExpect(status().isConflict());
        mvc.perform(get(home))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("2 个赞")))
            .andExpect(content().string(not(containsString("/vote"))));
        mvc.perform(post("/api/club-exhibition/vote")
            .session(studentSession).header("X-Workspace-Token", "test").param("club", "1"))
            .andExpect(status().isConflict());
        mvc.perform(post("/api/club-exhibition/vote/cancel")
            .session(studentSession).header("X-Workspace-Token", "test"))
            .andExpect(status().isConflict());
    }

    @Test
    void recognizesSafePreviewsAndFallsBackToOriginalDownload() throws Exception {
        var file = directory.resolve("upload");
        Files.writeString(file, "<html>Unknown format</html>");
        assertEquals(ExhibitionFile.ORIGINAL, ExhibitionFile.detect(file, "page.html"));
        assertEquals(ExhibitionFile.ORIGINAL, ExhibitionFile.detect(file, "page.png"));
        Files.write(file, java.util.HexFormat.of().parseHex("89504e470d0a1a0a"));
        assertEquals(ExhibitionFile.PNG, ExhibitionFile.detect(file, "image.png"));
        Files.write(file, new byte[0]);
        assertEquals(ExhibitionFile.ORIGINAL, ExhibitionFile.detect(file, "empty"));
    }

    @Test
    void submittingWithoutClubRoleWorksAndProtectsExistingSubmission() throws Exception {
        var store = store();
        var first = new Entry(
            2,
            "另一个社团",
            "",
            "",
            UUID.randomUUID().toString(),
            false,
            ExhibitionFile.VIDEO,
            "first",
            "first.mp4"
        );
        var second = new Entry(
            2,
            "另一个社团",
            "",
            "",
            UUID.randomUUID().toString(),
            false,
            ExhibitionFile.VIDEO,
            "second",
            "second.mp4"
        );
        assertNull(store.submit(first, time, false));
        assertThrows(ResponseStatusException.class, () ->
            store.submit(second, time, false)
        );
        assertEquals(first, store.read().entries().get(2));
        assertEquals(first, store.submit(second, time, true));
    }

    @Test
    void submissionRepliesWithExplicitSuccessAndFailure() throws Exception {
        var store = store();
        var student = new User();
        student.setEmail("student@example.test");
        var users = mock(IUserService.class);
        when(users.findByEmail(student.getEmail())).thenReturn(student);
        var accounts = new SchoolAccounts(users, null, null, null, null);
        var workspace = spy(new WorkspaceAccess(users, null));
        doReturn(List.of()).when(workspace).clubs(student);

        var club = new Club();
        club.setId(3);
        club.setClubName("社团三");
        var clubs = mock(ClubRepository.class);
        when(clubs.findAll()).thenReturn(List.of(club));
        when(clubs.findById(3)).thenReturn(Optional.of(club));
        when(clubs.findById(999)).thenReturn(Optional.empty());

        var mvc = MockMvcBuilders.standaloneSetup(
            new ExhibitionController(store, accounts, workspace, clubs, mock(AccountProfiles.class), null, "")
        ).build();
        var session = session(student.getEmail());
        var body = new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};

        mvc.perform(
            post("/api/club-exhibition/submission")
                .session(session)
                .header("X-Workspace-Token", "test")
                .header("X-Exhibition-Filename", "clip.mp4")
                .contentType("application/octet-stream")
                .param("club", "3")
                .content(body)
        )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.ok").value("true"))
            .andExpect(jsonPath("$.status").value("PENDING"))
            .andExpect(jsonPath("$.file").value("clip.mp4"));

        mvc.perform(
            post("/api/club-exhibition/submission")
                .session(session)
                .header("X-Workspace-Token", "test")
                .header("X-Exhibition-Filename", "clip.mp4")
                .contentType("application/octet-stream")
                .param("club", "999")
                .content(body)
        )
            .andExpect(status().isBadRequest())
            .andExpect(jsonPath("$.ok").value("false"))
            .andExpect(jsonPath("$.message").value("请选择有效社团"));

        assertEquals(1, store.read().entries().size());

        for (var extra : Map.of(2_000_000_001, "屋顶农场", 2_000_000_002, "青源制造").entrySet()) {
            int id = extra.getKey();
            mvc.perform(post("/api/club-exhibition/submission")
                .session(session)
                .header("X-Workspace-Token", "test")
                .header("X-Exhibition-Filename", "clip.mp4")
                .contentType("application/octet-stream")
                .param("club", String.valueOf(id))
                .content(body))
                .andExpect(status().isOk());
            var submitted = store.read().entries().get(id);
            assertEquals(extra.getValue(), submitted.clubName());
            assertFalse(submitted.approved());
            store.review(id, submitted.video(), true);
            verify(clubs, never()).findById(id);
            verify(clubs, never()).save(any());
        }
        time = VOTING_START;
        mvc.perform(post("/api/club-exhibition/vote").session(session)
            .header("X-Workspace-Token", "test").param("club", "2000000001"))
            .andExpect(status().isOk());
        store.vote("another-account", 2_000_000_002);
        assertEquals(Set.of(2_000_000_001, 2_000_000_002), Set.copyOf(store.read().votes().values()));
    }

    @Test
    void existingQingyuanSubmissionUsesCorrectedNameAndKeepsItsVote() throws Exception {
        Files.writeString(directory.resolve("exhibition.json"), """
            {"phase":"SUBMISSION","entries":{"2000000002":{"club":2000000002,
            "clubName":"清源制造","video":"existing","approved":true}},
            "votes":{"student":2000000002}}
            """);
        var state = store().read();
        assertEquals("青源制造", state.entries().get(2_000_000_002).clubName());
        assertEquals("existing", state.entries().get(2_000_000_002).video());
        assertEquals(2_000_000_002, state.votes().get("student"));
    }

    @Test
    void imagePreviewIsSmallerAndOriginalIsZipped() throws Exception {
        var store = store();
        String id = UUID.randomUUID().toString();
        var image = new BufferedImage(2000, 1500, BufferedImage.TYPE_INT_RGB);
        for (int x = 0; x < image.getWidth(); x++) {
            for (int y = 0; y < image.getHeight(); y++) {
                image.setRGB(x, y, (x * 31 + y * 17) & 0xFFFFFF);
            }
        }
        Path source = directory.resolve("source-" + id + ".png");
        ImageIO.write(image, "png", source.toFile());

        Path preview = store.preview(id, ExhibitionFile.PNG);
        assertNotNull(preview);
        ExhibitionMedia.writeImagePreview(source, preview);
        var scaled = ImageIO.read(preview.toFile());
        assertEquals(1440, scaled.getWidth());
        assertEquals(1080, scaled.getHeight());
        assertTrue(Files.size(preview) < Files.size(source));

        Path zip = store.originalZip(id);
        ExhibitionMedia.compressOriginal(source, zip, id + ".png");
        assertTrue(Files.isRegularFile(zip));
        Path extracted = ExhibitionMedia.extractOriginal(
            zip, store.extracted(id, ExhibitionFile.PNG)
        );
        assertNotNull(extracted);
        assertArrayEquals(Files.readAllBytes(source), Files.readAllBytes(extracted));
        // 第二次请求直接复用解压缓存
        assertEquals(
            extracted.toAbsolutePath(),
            ExhibitionMedia.extractOriginal(zip, extracted).toAbsolutePath()
        );
    }

    @Test
    void galleryServesCompressedPreviewAndDownloadsOriginalFromZip() throws Exception {
        var store = store();
        time = SUBMISSION_START;
        String id = UUID.randomUUID().toString();
        var entry = new ExhibitionStore.Entry(
            1, "社团一", "", "", id, false, ExhibitionFile.PNG, "submitter", "作品.png"
        );
        store.submit(entry, time, true);
        store.review(1, id, true);

        var image = new BufferedImage(1200, 800, BufferedImage.TYPE_INT_RGB);
        var g = image.createGraphics();
        g.setColor(Color.ORANGE);
        g.fillRect(0, 0, 1200, 800);
        g.dispose();
        Path source = directory.resolve("upload-" + id + ".png");
        ImageIO.write(image, "png", source.toFile());
        ExhibitionMedia.writeImagePreview(source, store.preview(id, ExhibitionFile.PNG));
        ExhibitionMedia.compressOriginal(source, store.originalZip(id), id + ".png");
        time = VOTING_START;

        var accounts = mock(SchoolAccounts.class);
        when(accounts.current(any())).thenThrow(
            new ResponseStatusException(HttpStatus.UNAUTHORIZED)
        );
        var controller = new ExhibitionController(
            store,
            accounts,
            mock(WorkspaceAccess.class),
            mock(ClubRepository.class),
            mock(AccountProfiles.class),
            null
        );
        var request = new MockHttpServletRequest();

        var preview = controller.video(id, false, request);
        assertEquals("image/jpeg", preview.getHeaders().getContentType().toString());
        assertNotEquals(
            "attachment",
            preview.getHeaders().getContentDisposition().getType()
        );
        var previewBody = (FileSystemResource) preview.getBody();
        assertArrayEquals(
            Files.readAllBytes(store.preview(id, ExhibitionFile.PNG)),
            Files.readAllBytes(previewBody.getFile().toPath())
        );

        var denied = assertThrows(ResponseStatusException.class,
            () -> controller.video(id, true, request));
        assertEquals(HttpStatus.FORBIDDEN, denied.getStatusCode());
        assertFalse(Files.exists(store.extracted(id, ExhibitionFile.PNG)));
        doReturn(new Teacher()).when(accounts).current(any());
        var downloaded = controller.video(id, true, request);
        assertEquals(
            "attachment",
            downloaded.getHeaders().getContentDisposition().getType()
        );
        var originalBody = (FileSystemResource) downloaded.getBody();
        assertArrayEquals(
            Files.readAllBytes(source),
            Files.readAllBytes(originalBody.getFile().toPath())
        );
        // 解压出的原文件会缓存在 extracted/ 下
        assertTrue(Files.isRegularFile(store.extracted(id, ExhibitionFile.PNG)));
    }


    @Test
    void pdfIsServedInlineAndWorkDetailPlaysVideoWithVote() throws Exception {
        var upload = directory.resolve("upload");
        Files.writeString(upload, "%PDF-1.7\nfixture\n");
        assertEquals(ExhibitionFile.PDF, ExhibitionFile.detect(upload, "作品.pdf"));
        assertTrue(ExhibitionFile.PDF.onlinePreview());
        assertFalse(ExhibitionFile.PDF.attachment);
        Files.write(upload, java.util.HexFormat.of().parseHex("0000001466747970717420206d6f6f76"));
        assertEquals(ExhibitionFile.MOV, ExhibitionFile.detect(upload, "作品.MOV"));
        assertTrue(ExhibitionFile.MOV.previewVideo());
        assertEquals("mp4", ExhibitionFile.MOV.previewExtension());
        assertEquals(
            ExhibitionFile.MOV,
            ExhibitionFile.correctLegacy(ExhibitionFile.ORIGINAL, "旧作品.mov")
        );
        assertEquals(
            ExhibitionFile.ORIGINAL,
            ExhibitionFile.correctLegacy(ExhibitionFile.ORIGINAL, "程序.exe")
        );

        var store = store();
        var student = new User();
        student.setEmail("student@example.test");
        student.setUsername("测试同学");
        var users = mock(IUserService.class);
        when(users.findByEmail(student.getEmail())).thenReturn(student);
        var accounts = spy(new SchoolAccounts(users, null, null, null, null));
        var studentKey = SchoolAccounts.key(student.getEmail());
        doReturn(student).when(accounts).find(studentKey);
        doReturn(
            Map.of(
                studentKey,
                new SchoolAccounts.Account(
                    studentKey,
                    "测试同学",
                    "",
                    "student",
                    "/api/campus-social/avatars/" + studentKey
                )
            )
        )
            .when(accounts)
            .directory();
        var workspace = spy(new WorkspaceAccess(users, null));
        doReturn(List.of()).when(workspace).clubs(student);
        var club = new Club();
        club.setId(1);
        club.setClubName("社团一");
        club.setClubItem("/other%20photo/club-one.png");
        var clubs = mock(ClubRepository.class);
        when(clubs.findById(1)).thenReturn(Optional.of(club));
        var profiles = new AccountProfiles(directory.resolve("profiles.json").toString());
        var templates = new ClassLoaderTemplateResolver();
        templates.setPrefix("templates/");
        templates.setSuffix(".html");
        templates.setTemplateMode("HTML");
        templates.setCharacterEncoding("UTF-8");
        var engine = new SpringTemplateEngine();
        engine.setTemplateResolver(templates);
        var views = new ThymeleafViewResolver();
        views.setTemplateEngine(engine);
        views.setCharacterEncoding("UTF-8");
        var mvc = MockMvcBuilders.standaloneSetup(
            new ExhibitionController(store, accounts, workspace, clubs, profiles, null, "manager-key")
        )
            .setViewResolvers(views)
            .build();
        var page = "/page/club-exhibition";

        // 旧数据：PDF 曾被识别成 ORIGINAL，原文件叫 <id>.bin，读取时按原文件名认回 PDF
        var pdfId = UUID.randomUUID().toString();
        var legacyPdf = new Entry(
            1,
            "社团一",
            "",
            "",
            pdfId,
            false,
            ExhibitionFile.ORIGINAL,
            studentKey,
            "展板.pdf"
        );
        store.submit(legacyPdf, time, true);
        Files.writeString(store.file(pdfId, ExhibitionFile.ORIGINAL), "%PDF-1.7 legacy");
        var videoId = UUID.randomUUID().toString();
        var video = new Entry(
            2,
            "社团二",
            "",
            "",
            videoId,
            false,
            ExhibitionFile.VIDEO,
            studentKey,
            "作品.mp4"
        );
        store.submit(video, time, true);
        Files.writeString(store.file(videoId, ExhibitionFile.VIDEO), "video fixture");
        time = DEADLINE.minusSeconds(1);
        store.review(1, pdfId, true);
        store.review(2, videoId, true);
        assertEquals(ExhibitionFile.PDF, store.read().entries().get(1).fileFormat());
        time = DEADLINE;

        var pdfFile = page + "/file/" + pdfId;
        mvc.perform(get(pdfFile))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Type", "application/pdf"))
            .andExpect(header().string("Content-Disposition", containsString("inline")))
            .andExpect(content().string("%PDF-1.7 legacy"));

        var studentSession = session(student.getEmail());
        mvc.perform(get(page + "/work/" + pdfId).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("id=\"work-pdf\"")))
            .andExpect(content().string(containsString("toolbar=0")))
            .andExpect(content().string(not(containsString("下载原文件"))))
            .andExpect(content().string(containsString("/page/user/home?account=" + studentKey)))
            .andExpect(content().string(containsString(pdfFile)))
            .andExpect(content().string(containsString("/page/clubs/1")))
            .andExpect(content().string(containsString("action=\"/api/club-exhibition/vote\"")))
            .andExpect(content().string(containsString(">点赞</button>")));
        mvc.perform(get(page + "/work/" + pdfId))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("登录校园账号后点赞")));
        mvc.perform(get(page + "/work/" + videoId).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("id=\"work-video\"")))
            .andExpect(content().string(containsString("autoplay")))
            .andExpect(content().string(containsString("muted")));
        mvc.perform(get(page + "/work/" + legacyPdf.video()).session(studentSession))
            .andExpect(content().string(not(containsString("此格式暂不支持在线预览"))));
        mvc.perform(get(page + "/work/" + UUID.randomUUID()))
            .andExpect(status().isNotFound());

        mvc.perform(get(page + "/home").session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("href=\"/page/clubs/1\"")))
            .andExpect(content().string(containsString("work-doc")))
            .andExpect(content().string(containsString(page + "/work/" + pdfId)));
        mvc.perform(get(page + "/file/" + pdfId).session(studentSession).param("download", "true"))
            .andExpect(status().isForbidden());
        mvc.perform(get(pdfFile).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Type", "application/pdf"))
            .andExpect(header().string("Content-Disposition", containsString("inline")));
        mvc.perform(post("/api/club-exhibition/vote").session(studentSession)
            .header("X-Workspace-Token", "test").param("club", "1"))
            .andExpect(status().isOk());
        mvc.perform(get(page + "/work/" + pdfId).session(studentSession))
            .andExpect(content().string(containsString("你已点赞")))
            .andExpect(content().string(not(containsString(">点赞</button>"))));
    }

    @Test
    void pdfPagesCanBeFlippedAndAdminCanWithdrawSubmission() throws Exception {
        var store = store();
        var admin = new Admin();
        admin.setEmail("admin@example.test");
        admin.setUsername("管理员");
        var student = new User();
        student.setEmail("student@example.test");
        student.setUsername("测试同学");
        var users = mock(IUserService.class);
        when(users.findByEmail(admin.getEmail())).thenReturn(admin);
        when(users.findByEmail(student.getEmail())).thenReturn(student);
        var accounts = spy(new SchoolAccounts(users, null, null, null, null));
        var studentKey = SchoolAccounts.key(student.getEmail());
        doReturn(student).when(accounts).find(studentKey);
        doReturn(Map.of(studentKey, new SchoolAccounts.Account(studentKey, "测试同学", "", "student")))
            .when(accounts).directory();
        var profiles = new AccountProfiles(directory.resolve("profiles.json").toString());
        var workspace = spy(new WorkspaceAccess(users, null));
        var club = new Club();
        club.setId(1);
        club.setClubName("社团一");
        doReturn(List.of(club)).when(workspace).clubs(admin);
        doReturn(List.of()).when(workspace).clubs(student);
        var clubs = mock(ClubRepository.class);
        when(clubs.findById(1)).thenReturn(Optional.of(club));
        when(clubs.findAll()).thenReturn(List.of(club));
        var templates = new ClassLoaderTemplateResolver();
        templates.setPrefix("templates/");
        templates.setSuffix(".html");
        templates.setTemplateMode("HTML");
        templates.setCharacterEncoding("UTF-8");
        var engine = new SpringTemplateEngine();
        engine.setTemplateResolver(templates);
        var views = new ThymeleafViewResolver();
        views.setTemplateEngine(engine);
        views.setCharacterEncoding("UTF-8");
        var mvc = MockMvcBuilders.standaloneSetup(
            new ExhibitionController(store, accounts, workspace, clubs, profiles, null, "manager-key")
        )
            .setViewResolvers(views)
            .build();
        var page = "/page/club-exhibition";

        var pdfId = UUID.randomUUID().toString();
        var pdfEntry = new Entry(1, "社团一", "", "", pdfId, false, ExhibitionFile.PDF, studentKey, "展板.pdf");
        store.submit(pdfEntry, time, true);
        try (var document = new org.apache.pdfbox.pdmodel.PDDocument()) {
            document.addPage(new org.apache.pdfbox.pdmodel.PDPage());
            document.addPage(new org.apache.pdfbox.pdmodel.PDPage());
            document.save(store.file(pdfId, ExhibitionFile.PDF).toFile());
        }
        store.review(1, pdfId, true);
        time = VOTING_START;

        // 第一页请求时补生成两页预览（旧作品也能用）
        mvc.perform(get(page + "/page/" + pdfId + "/1"))
            .andExpect(status().isOk())
            .andExpect(header().string("Content-Type", "image/jpeg"));
        assertEquals(2, store.previewPageCount(pdfId));
        mvc.perform(get(page + "/page/" + pdfId + "/2")).andExpect(status().isOk());
        mvc.perform(get(page + "/page/" + pdfId + "/3")).andExpect(status().isNotFound());
        var studentSession = session(student.getEmail());
        mvc.perform(get(page + "/work/" + pdfId).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(containsString("id=\"work-pages\"")))
            .andExpect(content().string(containsString("data-total=\"2\"")))
            .andExpect(content().string(containsString(page + "/page/" + pdfId + "/1")))
            .andExpect(content().string(not(containsString("id=\"work-pdf\""))));
        mvc.perform(get(page + "/home"))
            .andExpect(content().string(containsString("work-doc__thumb")));

        // 管理区有撤销按钮和上传入口，学生看不到
        mvc.perform(get(page).session(session(admin.getEmail())))
            .andExpect(content().string(containsString("撤销投稿")))
            .andExpect(content().string(containsString("data-upload")));
        mvc.perform(get(page).session(studentSession))
            .andExpect(content().string(not(containsString("撤销投稿"))))
            .andExpect(content().string(not(containsString("data-upload"))));

        store.vote(studentKey, 1);
        assertTrue(store.read().votes().containsKey(studentKey));
        var zip = store.originalZip(pdfId);
        Files.writeString(zip, "zip");
        mvc.perform(
            post("/api/club-exhibition/manage/withdraw")
                .session(studentSession)
                .header("X-Workspace-Token", "test")
                .param("club", "1")
                .param("video", pdfId)
        ).andExpect(status().isForbidden());
        mvc.perform(
            post("/api/club-exhibition/manage/withdraw")
                .session(session(admin.getEmail()))
                .header("X-Workspace-Token", "test")
                .param("club", "1")
                .param("video", pdfId)
        ).andExpect(status().isOk());
        assertFalse(store.read().entries().containsKey(1));
        assertTrue(store.read().votes().isEmpty());
        assertFalse(Files.exists(zip));
        assertFalse(Files.exists(store.previewPagesDir(pdfId)));
        mvc.perform(get(page + "/page/" + pdfId + "/1")).andExpect(status().isNotFound());

        // 投稿截止后：管理员仍可上传（直接发布），学生不行
        var mp4Head = new byte[] {0, 0, 0, 24, 'f', 't', 'y', 'p', 'i', 's', 'o', 'm'};
        mvc.perform(
            post("/api/club-exhibition/submission")
                .session(session(admin.getEmail()))
                .header("X-Workspace-Token", "test")
                .header("X-Exhibition-Filename", "admin-upload.mp4")
                .param("club", "1")
                .contentType("application/octet-stream")
                .content(mp4Head)
        )
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.status").value("APPROVED"));
        var uploaded = store.read().entries().get(1);
        assertNotNull(uploaded);
        assertTrue(uploaded.approved());
        mvc.perform(
            post("/api/club-exhibition/submission")
                .session(studentSession)
                .header("X-Workspace-Token", "test")
                .header("X-Exhibition-Filename", "student-upload.mp4")
                .param("club", "1")
                .contentType("application/octet-stream")
                .content(mp4Head)
        ).andExpect(status().isConflict());
    }

    @Test
    void slidesAndIMovieAreRecognizedAndIMoviePreviewIsExtracted() throws Exception {
        var upload = directory.resolve("upload");
        Files.writeString(upload, "anything");
        assertEquals(ExhibitionFile.SLIDES, ExhibitionFile.detect(upload, "展示.pptx"));
        assertEquals(ExhibitionFile.PPT, ExhibitionFile.detect(upload, "旧版.ppt"));
        assertEquals(ExhibitionFile.IMOVIE, ExhibitionFile.detect(upload, "参选视频.iMovieMobile"));
        assertEquals("mp4", ExhibitionFile.IMOVIE.previewExtension());
        assertTrue(ExhibitionFile.IMOVIE.onlinePreview());

        var zip = directory.resolve("project.iMovieMobile");
        byte[] small = new byte[] { 1, 2, 3 };
        byte[] big = new byte[] { 4, 5, 6, 7, 8 };
        try (var out = new java.util.zip.ZipOutputStream(Files.newOutputStream(zip))) {
            out.putNextEntry(new java.util.zip.ZipEntry("Assets/small.mp4"));
            out.write(small);
            out.closeEntry();
            out.putNextEntry(new java.util.zip.ZipEntry("Assets/big.mp4"));
            out.write(big);
            out.closeEntry();
        }
        var target = directory.resolve("preview.mp4");
        assertTrue(ExhibitionMedia.writeIMoviePreview(zip, target, ""));
        assertArrayEquals(big, Files.readAllBytes(target));
    }

    private ExhibitionStore store() {
        return new ExhibitionStore(
            new ObjectMapper(),
            directory.toString(),
            SUBMISSION_START,
            DEADLINE,
            VOTING_START,
            VOTING_END,
            new Clock() {
                @Override public ZoneId getZone() { return ZoneOffset.UTC; }
                @Override public Clock withZone(ZoneId zone) { return Clock.fixed(time, zone); }
                @Override public Instant instant() { return time; }
            }
        );
    }

    private static Entry entry(int club) {
        return new Entry(
            club,
            "社团 " + club,
            "作品标题",
            "作品介绍",
            UUID.randomUUID().toString(),
            false
        );
    }

    private static boolean cast(ExhibitionStore store, int club) throws Exception {
        try {
            store.vote("account", club);
            return true;
        } catch (ResponseStatusException e) {
            assertEquals(409, e.getStatusCode().value());
            return false;
        }
    }

    private static MockHttpSession session(String email) {
        var session = new MockHttpSession();
        session.setAttribute("authenticatedEmail", email);
        session.setAttribute("workspaceToken", "test");
        return session;
    }
}
