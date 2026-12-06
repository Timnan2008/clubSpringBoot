package com.qpwflshclub.formal_club.exhibition;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.qpwflshclub.formal_club.Clubs.pojo.Club;
import com.qpwflshclub.formal_club.Clubs.repository.ClubRepository;
import com.qpwflshclub.formal_club.User.pojo.Admin;
import com.qpwflshclub.formal_club.User.pojo.User;
import com.qpwflshclub.formal_club.User.service.IUserService;
import com.qpwflshclub.formal_club.exhibition.ExhibitionStore.Entry;
import com.qpwflshclub.formal_club.exhibition.ExhibitionStore.Phase;
import com.qpwflshclub.formal_club.social.service.SchoolAccounts;
import com.qpwflshclub.formal_club.workspace.service.WorkspaceAccess;
import java.awt.image.BufferedImage;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;
import org.thymeleaf.spring6.SpringTemplateEngine;
import org.thymeleaf.spring6.view.ThymeleafViewResolver;
import org.thymeleaf.templateresolver.ClassLoaderTemplateResolver;

class ExhibitionTest {

    @TempDir
    Path directory;

    @Test
    void reviewProtectsCurrentVersionAndOnlyOneConcurrentVotePersists() throws Exception {
        var store = store();
        var first = entry(1);
        var replacement = entry(1);
        var second = entry(2);
        store.submit(first, Instant.now(), true);
        store.submit(second, Instant.now(), true);
        store.submit(replacement, Instant.now(), true);
        assertThrows(ResponseStatusException.class, () -> store.review(1, first.video(), true));
        store.review(1, replacement.video(), true);
        store.review(2, second.video(), true);
        store.advance(Phase.REVIEW);
        store.advance(Phase.VOTING);
        assertThrows(ResponseStatusException.class, () -> store.submit(first, Instant.now(), true));
        try (var pool = Executors.newFixedThreadPool(2)) {
            var one = pool.submit(() -> cast(store, 1));
            var two = pool.submit(() -> cast(store, 2));
            assertNotEquals(one.get(), two.get());
        }
        var reopened = store();
        var winner = reopened.read().votes().get("account");
        reopened.vote("account", winner);
        assertEquals(1, reopened.read().votes().size());
        reopened.advance(Phase.RESULTS);
        assertThrows(ResponseStatusException.class, () -> reopened.vote("another", winner));
    }

    @Test
    void pageRendersAllStagesAndUnapprovedMediaStaysPrivate() throws Exception {
        var store = store();
        var entry = entry(1);
        store.submit(entry, Instant.now(), true);
        Files.writeString(store.video(entry.video()), "video");

        var admin = new Admin();
        admin.setEmail("admin@example.test");
        var student = new User();
        student.setEmail("student@example.test");
        var users = mock(IUserService.class);
        when(users.findByEmail(admin.getEmail())).thenReturn(admin);
        when(users.findByEmail(student.getEmail())).thenReturn(student);
        var accounts = new SchoolAccounts(users, null, null, null, null);
        var workspace = spy(new WorkspaceAccess(users, null));
        var club = new Club();
        club.setId(1);
        club.setClubName("社团一");
        doReturn(List.of(club)).when(workspace).clubs(admin);
        doReturn(List.of()).when(workspace).clubs(student);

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
            new ExhibitionController(store, accounts, workspace, mock(ClubRepository.class))
        )
            .setViewResolvers(views)
            .build();

        var adminSession = session(admin.getEmail());
        var studentSession = session(student.getEmail());
        var page = "/page/club-exhibition";
        var video = page + "/video/" + entry.video();

        mvc.perform(get(page))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("作品征集中")));
        mvc.perform(get(page).session(adminSession))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("审核通过")));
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
        store.advance(Phase.REVIEW);
        mvc.perform(get(page))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("作品审核中")));
        store.advance(Phase.VOTING);
        mvc.perform(get(video).header("Range", "bytes=0-1")).andExpect(status().isPartialContent());
        mvc.perform(get(page).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("投给这个作品")));
        mvc.perform(
            post("/api/club-exhibition/vote").session(studentSession).param("club", "1")
        ).andExpect(status().isForbidden());
        mvc.perform(
            post("/api/club-exhibition/vote")
                .session(studentSession)
                .header("X-Workspace-Token", "test")
                .param("club", "1")
        ).andExpect(status().isOk());
        mvc.perform(get(page).session(studentSession))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("你的票已提交")));
        store.advance(Phase.RESULTS);
        mvc.perform(get(page))
            .andExpect(status().isOk())
            .andExpect(content().string(org.hamcrest.Matchers.containsString("1 票")));
    }

    @Test
    void acceptsDocumentsAndImagesAndRejectsMismatchedContent() throws Exception {
        var pdf = directory.resolve("original.pdf");
        Files.writeString(pdf, "%PDF-1.4\n%%EOF");
        var savedPdf = directory.resolve("saved.pdf");
        ExhibitionFile.fromName("Presentation.PDF").prepare(pdf, savedPdf);
        assertTrue(Files.readString(savedPdf).startsWith("%PDF-"));

        var slides = directory.resolve("original.pptx");
        try (var out = new ZipOutputStream(Files.newOutputStream(slides))) {
            for (String name : List.of("[Content_Types].xml", "ppt/presentation.xml")) {
                out.putNextEntry(new ZipEntry(name));
                out.write(new byte[] { 1 });
                out.closeEntry();
            }
        }
        var savedSlides = directory.resolve("saved.pptx");
        ExhibitionFile.fromName("slides.pptx").prepare(slides, savedSlides);
        assertTrue(Files.isRegularFile(savedSlides));

        var png = directory.resolve("original.png");
        ImageIO.write(new BufferedImage(12, 8, BufferedImage.TYPE_INT_ARGB), "png", png.toFile());
        var savedImage = directory.resolve("saved.jpg");
        ExhibitionFile.fromName("image.png").prepare(png, savedImage);
        assertEquals(12, ImageIO.read(savedImage.toFile()).getWidth());

        assertThrows(ResponseStatusException.class, () ->
            ExhibitionFile.PDF.prepare(savedSlides, directory.resolve("mismatch.pdf"))
        );
        assertThrows(ResponseStatusException.class, () -> ExhibitionFile.fromName("macro.pptm"));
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
            "first"
        );
        var second = new Entry(
            2,
            "另一个社团",
            "",
            "",
            UUID.randomUUID().toString(),
            false,
            ExhibitionFile.VIDEO,
            "second"
        );
        assertNull(store.submit(first, Instant.now(), false));
        assertThrows(ResponseStatusException.class, () ->
            store.submit(second, Instant.now(), false)
        );
        assertEquals(first, store.read().entries().get(2));
        assertEquals(first, store.submit(second, Instant.now(), true));
    }

    private ExhibitionStore store() {
        return new ExhibitionStore(
            new ObjectMapper(),
            directory.toString(),
            "2999-01-01T00:00:00Z"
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
