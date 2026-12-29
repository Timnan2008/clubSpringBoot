package com.qpwflshclub.formal_club.exhibition;

import com.qpwflshclub.formal_club.Clubs.pojo.Club;
import com.qpwflshclub.formal_club.Clubs.repository.ClubRepository;
import com.qpwflshclub.formal_club.User.pojo.*;
import com.qpwflshclub.formal_club.exhibition.ExhibitionStore.Entry;
import com.qpwflshclub.formal_club.exhibition.ExhibitionStore.Phase;
import com.qpwflshclub.formal_club.social.service.AccountProfiles;
import com.qpwflshclub.formal_club.social.service.SchoolAccounts;
import com.qpwflshclub.formal_club.workspace.service.WorkspaceAccess;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.InputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.text.Collator;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.stream.Collectors;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.*;
import org.springframework.http.*;
import org.springframework.stereotype.Controller;
import org.springframework.ui.Model;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.*;
import org.springframework.web.server.ResponseStatusException;

@Controller
public class ExhibitionController {

    private static final String PAGE = "/page/club-exhibition";
    private static final String API = "/api/club-exhibition";
    // Reserved exhibition IDs. These entries do not belong to the club directory.
    private static final List<SubmissionChoice> EXHIBITION_ONLY_CHOICES = List.of(
        new SubmissionChoice(2_000_000_001, "屋顶农场"),
        new SubmissionChoice(ExhibitionStore.QINGYUAN_CLUB_ID, ExhibitionStore.QINGYUAN_CLUB_NAME)
    );

    // Canonical account key. The production grant is independent of display name and role.
    private static final String VOTE_MANAGER_KEY =
        "3c177b456aa7cfe266c4d4a6acb7919d0304cf0747f79c51722313393c872ea1";

    private static final DateTimeFormatter CHINA_DATE = DateTimeFormatter.ofPattern(
        "M 月 d 日"
    ).withZone(ZoneId.of("Asia/Shanghai"));

    private static final DateTimeFormatter CHINA_DATE_TIME = DateTimeFormatter.ofPattern(
        "M 月 d 日 HH:mm"
    ).withZone(ZoneId.of("Asia/Shanghai"));

    private final ExhibitionStore store;
    private final SchoolAccounts accounts;
    private final WorkspaceAccess workspace;
    private final ClubRepository clubs;
    private final AccountProfiles profiles;
    private final String voteManagerKey;
    /** 服务器上的 ffmpeg 路径/命令；留空则视频只打包不转码。 */
    @Value("${club.exhibition-ffmpeg:}")
    private String ffmpeg = "";

    public record SubmissionChoice(int id, String clubName) {}

    public record Voter(String key, String name, String studentNumber) {}

    @Autowired
    public ExhibitionController(
        ExhibitionStore store,
        SchoolAccounts accounts,
        WorkspaceAccess workspace,
        ClubRepository clubs,
        AccountProfiles profiles
    ) {
        this(store, accounts, workspace, clubs, profiles, VOTE_MANAGER_KEY);
    }

    ExhibitionController(
        ExhibitionStore store,
        SchoolAccounts accounts,
        WorkspaceAccess workspace,
        ClubRepository clubs,
        AccountProfiles profiles,
        String voteManagerKey
    ) {
        this.store = store;
        this.accounts = accounts;
        this.workspace = workspace;
        this.clubs = clubs;
        this.profiles = profiles;
        this.voteManagerKey = voteManagerKey;
    }

    @GetMapping(PAGE)
    public String page(HttpServletRequest request, HttpServletResponse response, Model model)
        throws IOException {
        response.setHeader("Cache-Control", "no-store");
        var phase = store.phaseAt(store.now());
        var state = store.read();
        var user = viewer(request);
        boolean manager = managesVotes(user);
        boolean admin = user instanceof Admin;
        boolean canDownload = staff(user);
        var manageable = user == null ? List.<Club>of() : workspace.clubs(user);
        var account = user == null ? null : SchoolAccounts.key(user.getEmail());
        var choices = user != null && phase == Phase.SUBMISSION
            ? submissionChoices()
            : List.<SubmissionChoice>of();
        var ownEntries =
            account == null
                ? List.<Entry>of()
                : state
                      .entries()
                      .values()
                      .stream()
                      .filter(
                          entry ->
                              account.equals(entry.submitter()) ||
                              canManage(manageable, entry.club())
                      )
                      .toList();
        addGallery(model, request, state, phase, user, PAGE);
        model.addAttribute("submissionStart", CHINA_DATE.format(store.submissionStart));
        model.addAttribute("deadline", CHINA_DATE.format(store.deadline.minusSeconds(1)));
        model.addAttribute("votingStart", CHINA_DATE.format(store.votingStart));
        model.addAttribute("staff", canDownload || manager);
        model.addAttribute("canDownload", canDownload);
        model.addAttribute("manager", manager);
        model.addAttribute("mayReview", admin || manager);
        if (manager) model.addAttribute("votersByClub", votersByClub(state));
        model.addAttribute("manageable", manageable);
        model.addAttribute("choices", choices);
        model.addAttribute("ownEntries", ownEntries);
        model.addAttribute("entries", canDownload || manager ? state.entries() : Map.of());
        return "page/club-exhibition";
    }

    private List<SubmissionChoice> submissionChoices() {
        var choices = new ArrayList<SubmissionChoice>();
        clubs.findAll().stream()
            .sorted(Comparator.comparing(
                Club::getClubName, Comparator.nullsLast(Collator.getInstance(Locale.SIMPLIFIED_CHINESE))
            ))
            .map(club -> new SubmissionChoice(club.getId(), club.getClubName()))
            .forEach(choices::add);
        choices.addAll(EXHIBITION_ONLY_CHOICES);
        return choices;
    }

    private Map<Integer, List<Voter>> votersByClub(ExhibitionStore.State state) {
        if (state.votes().isEmpty()) return Map.of();
        var directory = accounts.directory();
        Map<Integer, List<Voter>> voters = new LinkedHashMap<>();
        state.votes().forEach((key, club) -> {
            var person = directory.get(key);
            voters.computeIfAbsent(club, ignored -> new ArrayList<>()).add(new Voter(
                key, person == null ? "账号已停用" : person.name(),
                profiles.studentNumberForAccount(key)
            ));
        });
        return voters;
    }

    @GetMapping(PAGE + "/home")
    public String home(HttpServletRequest request, HttpServletResponse response, Model model)
        throws IOException {
        response.setHeader("Cache-Control", "no-store");
        var phase = store.phaseAt(store.now());
        if (publicPhase(phase)) {
            addGallery(model, request, store.read(), phase, viewer(request), "/");
        }
        return "fragments/exhibition-gallery :: gallery";
    }

    private void addGallery(
        Model model, HttpServletRequest request, ExhibitionStore.State state,
        Phase phase, UserBase user, String loginNext
    ) {
        Map<Integer, Long> counts =
            phase == Phase.RESULTS
                ? state
                      .votes()
                      .values()
                      .stream()
                      .collect(Collectors.groupingBy(id -> id, Collectors.counting()))
                : Map.of();
        var visible = !publicPhase(phase) ? List.<Entry>of() : state
            .entries()
            .values()
            .stream()
            .filter(Entry::approved)
            .sorted(
                Comparator.<Entry>comparingLong(entry -> counts.getOrDefault(entry.club(), 0L))
                    .reversed()
                    .thenComparingInt(Entry::club)
            )
            .toList();
        var account = user == null ? null : SchoolAccounts.key(user.getEmail());
        Map<Integer, Club> clubInfo = new LinkedHashMap<>();
        for (Entry entry : visible) {
            if (!clubInfo.containsKey(entry.club())) {
                clubInfo.put(entry.club(), clubs.findById(entry.club()).orElse(null));
            }
        }
        model.addAttribute("people", accounts.directory());
        model.addAttribute("clubInfo", clubInfo);
        model.addAttribute("canDownload", staff(user));
        model.addAttribute("phase", phase.name());
        model.addAttribute("votingDeadline", CHINA_DATE_TIME.format(store.votingEnd));
        model.addAttribute("loggedIn", user != null);
        model.addAttribute("canVote", student(user));
        model.addAttribute("token", user == null ? "" : workspace.token(request));
        model.addAttribute("loginNext", loginNext);
        model.addAttribute("visible", visible);
        model.addAttribute("counts", counts);
        model.addAttribute("voted", account == null ? null : state.votes().get(account));
    }

    private static boolean publicPhase(Phase phase) {
        return phase == Phase.VOTING || phase == Phase.RESULTS;
    }

    @PostMapping(value = API + "/submission", consumes = MediaType.APPLICATION_OCTET_STREAM_VALUE)
    @ResponseBody
    public Map<String, String> submit(
        @RequestParam int club,
        @RequestHeader("X-Exhibition-Filename") String filename,
        HttpServletRequest request
    ) throws IOException {
        String decoded;
        try {
            decoded = URLDecoder.decode(filename, StandardCharsets.UTF_8);
        } catch (IllegalArgumentException e) {
            throw SchoolAccounts.error(400, "无法读取文件名，请重新选择文件");
        }
        try (var stream = request.getInputStream()) {
            return saveSubmission(club, decoded, stream, request);
        }
    }

    @PostMapping(value = API + "/submission", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseBody
    public Map<String, String> submitMultipart(
        @RequestParam int club,
        @RequestParam MultipartFile file,
        HttpServletRequest request
    ) throws IOException {
        try (var stream = file.getInputStream()) {
            return saveSubmission(club, file.getOriginalFilename(), stream, request);
        }
    }

    private Map<String, String> saveSubmission(
        int club,
        String filename,
        InputStream stream,
        HttpServletRequest request
    ) throws IOException {
        Instant receivedAt = store.now();
        var user = accounts.current(request);
        workspace.mutation(request);
        store.requireSubmissionAt(receivedAt);
        var exhibitionChoice = EXHIBITION_ONLY_CHOICES.stream()
            .filter(choice -> choice.id() == club)
            .findFirst();
        String clubName = exhibitionChoice.map(SubmissionChoice::clubName).orElseGet(() ->
            clubs.findById(club)
                .orElseThrow(() -> SchoolAccounts.error(400, "请选择有效社团"))
                .getClubName()
        );
        boolean canManageClub = exhibitionChoice.isPresent()
            ? user instanceof Admin || managesVotes(user)
            : canManage(workspace.clubs(user), club);
        String name = cleanFilename(filename);
        String id = UUID.randomUUID().toString();
        Path input = store.stagingFile();
        Path zip = store.originalZip(id);
        Path preview = null;
        boolean saved = false;
        try {
            Files.copy(stream, input, StandardCopyOption.REPLACE_EXISTING);
            ExhibitionFile format = ExhibitionFile.detect(input, name);
            // 先做出轻量预览：图片缩到最长边 1440 的 JPEG；视频在服务器有 ffmpeg 时转低码率 MP4。
            Path previewPath = store.preview(id, format);
            if (previewPath != null) {
                try {
                    if (format.previewImage()) {
                        ExhibitionMedia.writeImagePreview(input, previewPath);
                    } else if (format.previewVideo()) {
                        ExhibitionMedia.writeVideoPreview(input, previewPath, ffmpeg);
                    }
                    if (
                        Files.isRegularFile(previewPath) && Files.size(previewPath) > 0
                    ) {
                        preview = previewPath;
                    } else {
                        ExhibitionMedia.deleteQuietly(previewPath);
                    }
                } catch (IOException e) {
                    LoggerFactory.getLogger(ExhibitionController.class).warn(
                        "展品预览生成失败，回退到原文件：{}", e.toString()
                    );
                    ExhibitionMedia.deleteQuietly(previewPath);
                }
            }
            // 原始文件压缩成 zip 存起来（有人要原文件时再单独解压）。
            ExhibitionMedia.compressOriginal(input, zip, id + "." + format.extension);
            var previous = store.submit(
                new Entry(
                    club,
                    clubName,
                    "",
                    "",
                    id,
                    false,
                    format,
                    SchoolAccounts.key(user.getEmail()),
                    name
                ),
                receivedAt,
                canManageClub
            );
            saved = true;
            if (previous != null) removeMedia(previous);
        } finally {
            removeTemporary(input);
            if (!saved) {
                if (zip != null) removeTemporary(zip);
                if (preview != null) removeTemporary(preview);
            }
        }
        return Map.of(
            "ok",
            "true",
            "status",
            "PENDING",
            "message",
            "作品已提交，等待审核",
            "file",
            name,
            "club",
            String.valueOf(club)
        );
    }

    private static String cleanFilename(String filename) {
        String name = Objects.toString(filename, "").replace('\\', '/');
        name = name
            .substring(name.lastIndexOf('/') + 1)
            .replaceAll("[\\p{Cntrl}]", "")
            .strip();
        return name.isEmpty() ? "作品文件" : name;
    }

    @PostMapping(API + "/review")
    @ResponseBody
    public Map<String, String> review(
        @RequestParam int club,
        @RequestParam String video,
        @RequestParam boolean approve,
        HttpServletRequest request
    ) throws IOException {
        requireReviewer(request);
        store.review(club, video, approve);
        return Map.of("ok", "true", "message", approve ? "已审核通过" : "已撤回通过");
    }

    @PostMapping(API + "/vote")
    @ResponseBody
    public Map<String, String> vote(@RequestParam int club, HttpServletRequest request)
        throws IOException {
        var user = accounts.current(request);
        workspace.mutation(request);
        if (!student(user)) throw SchoolAccounts.error(403, "请使用学生账号点赞");
        store.vote(SchoolAccounts.key(user.getEmail()), club);
        return Map.of("ok", "true", "message", "点赞成功");
    }

    @PostMapping(API + "/manage/vote/add")
    @ResponseBody
    public Map<String, String> addVote(@RequestParam int club, @RequestParam String studentNumber,
        HttpServletRequest request) throws IOException {
        String operator = requireVoteManager(request);
        String account = profiles.accountForStudentNumber(studentNumber)
            .orElseThrow(() -> SchoolAccounts.error(404, "该学号尚未绑定校园账号"));
        if (!student(accounts.find(account))) throw SchoolAccounts.error(400, "该学号未绑定可点赞的学生账号");
        store.adjustVote(operator, account, club, true);
        return Map.of("ok", "true", "message", "已添加点赞");
    }

    @PostMapping(API + "/manage/vote/remove")
    @ResponseBody
    public Map<String, String> removeVote(@RequestParam int club, @RequestParam String account,
        HttpServletRequest request) throws IOException {
        String operator = requireVoteManager(request);
        store.adjustVote(operator, account, club, false);
        return Map.of("ok", "true", "message", "已撤销点赞");
    }

    private String requireVoteManager(HttpServletRequest request) {
        var user = accounts.current(request);
        if (!managesVotes(user)) throw SchoolAccounts.error(403, "没有点赞管理权限");
        workspace.mutation(request);
        return voteManagerKey;
    }

    /** 作品详情：视频进入即播，PDF 直接内嵌显示，点赞就在这一页。 */
    @GetMapping(PAGE + "/work/{id}")
    public String work(
        @PathVariable String id,
        HttpServletRequest request,
        HttpServletResponse response,
        Model model
    ) throws IOException {
        response.setHeader("Cache-Control", "no-store");
        if (!id.matches("[a-f0-9-]{36}")) throw SchoolAccounts.error(404, "作品不存在");
        var phase = store.phaseAt(store.now());
        var state = store.read();
        var user = viewer(request);
        boolean canDownload = staff(user);
        var entry = state
            .entries()
            .values()
            .stream()
            .filter(item -> item.video().equals(id))
            .findFirst()
            .orElseThrow(() -> SchoolAccounts.error(404, "作品不存在"));
        if (!canDownload && (!entry.approved() || !publicPhase(phase))) {
            throw SchoolAccounts.error(404, "作品不存在");
        }
        var account = user == null ? null : SchoolAccounts.key(user.getEmail());
        var directory = accounts.directory();
        model.addAttribute("entry", entry);
        model.addAttribute("format", entry.fileFormat());
        model.addAttribute("club", clubs.findById(entry.club()).orElse(null));
        model.addAttribute(
            "submitter",
            entry.submitter() == null ? null : directory.get(entry.submitter())
        );
        model.addAttribute("phase", phase.name());
        model.addAttribute("votingDeadline", CHINA_DATE_TIME.format(store.votingEnd));
        model.addAttribute("loggedIn", user != null);
        model.addAttribute("canVote", student(user));
        model.addAttribute("token", user == null ? "" : workspace.token(request));
        model.addAttribute("loginNext", PAGE + "/work/" + entry.video());
        model.addAttribute("voted", account == null ? null : state.votes().get(account));
        model.addAttribute(
            "count",
            state.votes().values().stream().filter(clubId -> clubId == entry.club()).count()
        );
        model.addAttribute("canDownload", canDownload);
        model.addAttribute("manageable", user == null ? List.<Club>of() : workspace.clubs(user));
        model.addAttribute("fileUrl", PAGE + "/file/" + entry.video());
        return "page/club-exhibition-work";
    }

    @GetMapping({ PAGE + "/video/{id}", PAGE + "/file/{id}" })
    public ResponseEntity<Resource> video(
        @PathVariable String id,
        @RequestParam(defaultValue = "false") boolean download,
        HttpServletRequest request
    ) throws IOException {
        if (!id.matches("[a-f0-9-]{36}")) throw SchoolAccounts.error(404, "作品不存在");
        var state = store.read();
        var entry = state
            .entries()
            .values()
            .stream()
            .filter(item -> item.video().equals(id))
            .findFirst()
            .orElseThrow(() -> SchoolAccounts.error(404, "作品不存在"));
        boolean staff = staff(viewer(request));
        if (!staff && (!entry.approved() || !publicPhase(store.phaseAt(store.now())))) {
            throw SchoolAccounts.error(404, "作品不存在");
        }
        ExhibitionFile format = entry.fileFormat();
        // 普通访客仅允许在线预览，原文件下载（包括非预览格式）仅限教师/管理员。
        if (!staff && (download || format.attachment)) {
            throw SchoolAccounts.error(403, "仅教师或管理员可下载原文件");
        }
        // 在线看默认给压缩预览；点“下载原文件”时才从 zip 里单独解压那一份原文件。
        if (!download && format.previewExtension() != null) {
            Path preview = store.preview(id, format);
            if (preview != null && Files.isRegularFile(preview)) {
                String type = format.previewImage() ? "image/jpeg" : "video/mp4";
                return ResponseEntity
                    .ok()
                    .contentType(MediaType.parseMediaType(type))
                    .cacheControl(CacheControl.noStore())
                    .header("X-Content-Type-Options", "nosniff")
                    .body(new FileSystemResource(preview));
            }
        }
        Path path = originalPath(id, format);
        if (path == null) throw SchoolAccounts.error(404, "作品不存在");
        var response = ResponseEntity.ok().contentType(
            MediaType.parseMediaType(format.contentType)
        );
        if (download || format.attachment) {
            response.header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition.attachment()
                    .filename(
                        Objects.requireNonNullElse(
                            entry.originalName(),
                            "exhibition-" + id + "." + format.extension
                        ),
                        StandardCharsets.UTF_8
                    )
                    .build()
                    .toString()
            );
        } else if (format.pdf()) {
            response.header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition.inline()
                    .filename(
                        Objects.requireNonNullElse(
                            entry.originalName(),
                            "exhibition-" + id + ".pdf"
                        ),
                        StandardCharsets.UTF_8
                    )
                    .build()
                    .toString()
            );
        }
        return response
            .cacheControl(CacheControl.noStore())
            .header("X-Content-Type-Options", "nosniff")
            .body(new FileSystemResource(path));
    }

    private static boolean canManage(List<Club> manageable, int club) {
        return manageable.stream().anyMatch(item -> item.getId() == club);
    }

    private UserBase viewer(HttpServletRequest request) {
        try {
            return accounts.current(request);
        } catch (ResponseStatusException e) {
            if (e.getStatusCode().value() == 401 || e.getStatusCode().value() == 403) return null;
            throw e;
        }
    }

    private void requireReviewer(HttpServletRequest request) {
        var user = accounts.current(request);
        if (!(user instanceof Admin) && !managesVotes(user)) throw SchoolAccounts.error(
            403,
            "仅管理员可操作"
        );
        workspace.mutation(request);
    }

    private boolean managesVotes(UserBase user) {
        return user != null && !voteManagerKey.isEmpty() &&
            voteManagerKey.equals(SchoolAccounts.key(user.getEmail()));
    }

    private static boolean staff(UserBase user) {
        return user instanceof Admin || user instanceof Teacher;
    }

    private static boolean student(UserBase user) {
        return user instanceof User || user instanceof ClubPresident;
    }

    /** 原始文件：优先旧版散文件，其次从 zip 里单独解压缓存。 */
    private Path originalPath(String id, ExhibitionFile format) throws IOException {
        Path plain = store.file(id, format);
        if (Files.isRegularFile(plain)) return plain;
        // 旧版 PDF/MOV 识别成 ORIGINAL，散文件仍保存在 <id>.bin。
        if (format.pdf() || format.video()) {
            Path legacy = store.file(id, ExhibitionFile.ORIGINAL);
            if (Files.isRegularFile(legacy)) return legacy;
        }
        Path extracted = ExhibitionMedia.extractOriginal(
            store.originalZip(id),
            store.extracted(id, format)
        );
        return extracted != null && Files.isRegularFile(extracted) ? extracted : null;
    }

    /** 替换投稿时清掉旧稿的散文件、zip、预览和解压缓存。 */
    private void removeMedia(Entry entry) {
        String id = entry.video();
        for (ExhibitionFile format : ExhibitionFile.values()) {
            removeTemporary(store.file(id, format));
            removeTemporary(store.extracted(id, format));
            Path preview = store.preview(id, format);
            if (preview != null) removeTemporary(preview);
        }
        removeTemporary(store.originalZip(id));
    }

    private static void removeTemporary(Path path) {
        try {
            Files.deleteIfExists(path);
        } catch (IOException e) {
            LoggerFactory.getLogger(ExhibitionController.class).warn(
                "Unable to remove exhibition media {}",
                path,
                e
            );
        }
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<Map<String, String>> error(ResponseStatusException e) {
        return ResponseEntity.status(e.getStatusCode()).body(
            Map.of("ok", "false", "message", Objects.toString(e.getReason(), "请求失败"))
        );
    }

    /** 上传中途断流、磁盘写失败等运行期异常，也要明确回一个失败结果给前端。 */
    @ExceptionHandler(IOException.class)
    public ResponseEntity<Map<String, String>> ioError(IOException e) {
        LoggerFactory.getLogger(ExhibitionController.class).warn("Exhibition submission failed", e);
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(
            Map.of("ok", "false", "message", "作品保存失败，请重试")
        );
    }
}
