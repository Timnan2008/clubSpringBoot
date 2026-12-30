package com.qpwflshclub.formal_club.exhibition;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.*;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ExhibitionStore {

    static final int QINGYUAN_CLUB_ID = 2_000_000_002;
    static final String QINGYUAN_CLUB_NAME = "青源制造";

    public enum Phase {
        UPCOMING,
        SUBMISSION,
        REVIEW,
        VOTING,
        RESULTS,
    }

    public record Entry(
        int club,
        String clubName,
        String title,
        String description,
        String video,
        boolean approved,
        ExhibitionFile format,
        String submitter,
        String originalName
    ) {
        public Entry {
            if (club == QINGYUAN_CLUB_ID) clubName = QINGYUAN_CLUB_NAME;
        }

        public Entry(
            int club,
            String clubName,
            String title,
            String description,
            String video,
            boolean approved
        ) {
            this(
                club,
                clubName,
                title,
                description,
                video,
                approved,
                ExhibitionFile.VIDEO,
                null,
                null
            );
        }

        public ExhibitionFile fileFormat() {
            return format == null ? ExhibitionFile.VIDEO : format;
        }

        Entry approved(boolean value) {
            return new Entry(
                club,
                clubName,
                title,
                description,
                video,
                value,
                fileFormat(),
                submitter,
                originalName
            );
        }

        Entry withFormat(ExhibitionFile value) {
            return new Entry(
                club,
                clubName,
                title,
                description,
                video,
                approved,
                value,
                submitter,
                originalName
            );
        }
    }

    // Keep the legacy phase field so existing submission state can still be read.
    public record VoteAdjustment(String time, String operator, String account, int club, boolean added) {}

    public record State(
        Phase phase, Map<Integer, Entry> entries, Map<String, Integer> votes,
        List<VoteAdjustment> adjustments
    ) {
        public State {
            adjustments = adjustments == null ? List.of() : adjustments;
        }

        String voteKey(String account, String rosterKey) {
            return !rosterKey.isEmpty() && votes.containsKey(rosterKey) ? rosterKey : account;
        }
    }

    private final ObjectMapper mapper;
    private final Path root;
    private final Clock clock;
    final Instant submissionStart;
    final Instant deadline;
    final Instant votingStart;
    final Instant votingEnd;

    @Autowired
    public ExhibitionStore(
        ObjectMapper mapper,
        @Value("${club.exhibition-dir:./data/club-exhibition-2026}") String root,
        @Value("${club.exhibition-submission-start:2026-12-13T16:00:00Z}") String submissionStart,
        @Value("${club.exhibition-deadline:2026-12-28T16:00:00Z}") String deadline,
        @Value("${club.exhibition-voting-start:2026-12-28T16:00:00Z}") String votingStart,
        @Value("${club.exhibition-voting-end:2026-12-31T15:00:00Z}") String votingEnd
    ) {
        this(mapper, root, Instant.parse(submissionStart), Instant.parse(deadline),
            Instant.parse(votingStart), Instant.parse(votingEnd), Clock.systemUTC());
    }

    ExhibitionStore(
        ObjectMapper mapper, String root, Instant submissionStart, Instant deadline, Instant votingStart,
        Instant votingEnd, Clock clock
    ) {
        if (!submissionStart.isBefore(deadline) || deadline.isAfter(votingStart) ||
            !votingStart.isBefore(votingEnd)) {
            throw new IllegalArgumentException("Invalid exhibition schedule");
        }
        this.mapper = mapper;
        this.root = Path.of(root).toAbsolutePath().normalize();
        this.submissionStart = submissionStart;
        this.deadline = deadline;
        this.votingStart = votingStart;
        this.votingEnd = votingEnd;
        this.clock = clock;
    }

    Instant now() {
        return clock.instant();
    }

    Phase phaseAt(Instant time) {
        if (time.isBefore(submissionStart)) return Phase.UPCOMING;
        if (time.isBefore(deadline)) return Phase.SUBMISSION;
        if (time.isBefore(votingStart)) return Phase.REVIEW;
        if (time.isBefore(votingEnd)) return Phase.VOTING;
        return Phase.RESULTS;
    }

    public synchronized State read() throws IOException {
        Path path = root.resolve("exhibition.json");
        State state = Files.exists(path)
            ? mapper.readValue(path.toFile(), State.class)
            : new State(Phase.SUBMISSION, new LinkedHashMap<>(), new LinkedHashMap<>(), List.of());
        // 旧数据里 PDF 被记成 ORIGINAL，这里统一按原文件名认回 PDF 格式。
        Map<Integer, Entry> entries = new LinkedHashMap<>();
        boolean corrected = false;
        for (var item : state.entries().entrySet()) {
            Entry entry = item.getValue();
            ExhibitionFile format = ExhibitionFile.correctLegacy(
                entry.fileFormat(),
                entry.originalName()
            );
            if (format != entry.fileFormat()) {
                corrected = true;
                entry = entry.withFormat(format);
            }
            entries.put(item.getKey(), entry);
        }
        return corrected
            ? new State(state.phase(), entries, state.votes(), state.adjustments())
            : state;
    }

    Path video(String id) {
        return file(id, ExhibitionFile.VIDEO);
    }

    Path file(String id, ExhibitionFile format) {
        return root.resolve(id + "." + format.extension);
    }

    /** 上传后原始文件打包存放的位置（新投稿用）；旧的纯文件仍然可以直接读取。 */
    Path originalZip(String id) {
        return root.resolve(id + ".zip");
    }

    /** 压缩后的在线预览文件；没有预览时返回 null。 */
    Path preview(String id, ExhibitionFile format) {
        String ext = format.previewExtension();
        return ext == null ? null : root.resolve(id + "-preview." + ext);
    }

    /** PDF / PPT 的逐页预览图片目录，里面是 1.jpg、2.jpg…… */
    Path previewPagesDir(String id) {
        return root.resolve(id + "-pages");
    }

    /** 第 page 页（从 1 开始）的预览图片。 */
    Path previewPage(String id, int page) {
        return previewPagesDir(id).resolve(page + ".jpg");
    }

    /** 已经生成好的预览页数；目录不存在时返回 0。 */
    int previewPageCount(String id) {
        Path dir = previewPagesDir(id);
        if (!Files.isDirectory(dir)) return 0;
        try (var files = Files.list(dir)) {
            return (int) files.filter(Files::isRegularFile)
                .map(p -> p.getFileName().toString())
                .filter(name -> name.matches("\\d+\\.jpg"))
                .count();
        } catch (IOException e) {
            return 0;
        }
    }

    /** 视频预览（含 iMovie 工程抽出的片段）是否存在。 */
    boolean hasVideoPreview(String id, ExhibitionFile format) {
        Path preview = preview(id, format);
        return preview != null && Files.isRegularFile(preview) && preview.toFile().length() > 0;
    }

    /** 有人请求原始文件时，从压缩包里单独解压出来的缓存位置。 */
    Path extracted(String id, ExhibitionFile format) {
        return root.resolve("extracted").resolve(id + "." + format.extension);
    }

    Path stagingFile() throws IOException {
        Files.createDirectories(root);
        return Files.createTempFile(root, "upload-", ".part");
    }

    void requireSubmissionAt(Instant time) {
        if (time.isBefore(submissionStart)) throw conflict("作品提交尚未开放");
        if (!time.isBefore(deadline)) throw conflict("作品提交已截止");
    }

    synchronized Entry submit(Entry entry, Instant receivedAt, boolean canManageClub)
        throws IOException {
        return submit(entry, receivedAt, canManageClub, false);
    }

    /**
     * 保存投稿。allowClosed 为 true 时（管理员/评奖管理员上传）不受投稿时间限制，
     * 可在投稿结束后的投票、结果阶段上传或替换作品。
     */
    synchronized Entry submit(
        Entry entry, Instant receivedAt, boolean canManageClub, boolean allowClosed
    ) throws IOException {
        State state = read();
        if (!allowClosed) {
            requireSubmissionAt(receivedAt);
            requireSubmissionAt(now());
        }
        Entry previous = state.entries().get(entry.club());
        if (
            previous != null &&
            !canManageClub &&
            !Objects.equals(previous.submitter(), entry.submitter())
        ) {
            throw conflict("该社团已有作品，请由原投稿者或社团负责人更新");
        }
        state.entries().put(entry.club(), entry);
        save(state);
        return previous;
    }

    synchronized void review(int club, String video, boolean approve) throws IOException {
        State state = read();
        Entry entry = state.entries().get(club);
        if (entry == null || !entry.video().equals(video)) {
            throw conflict("该作品有更新，请刷新页面后重新审核");
        }
        Phase phase = phaseAt(now());
        if (phase == Phase.RESULTS || (phase == Phase.VOTING && !approve)) {
            throw conflict("当前阶段无法更改此作品的审核状态");
        }
        if (entry.approved() == approve) return;
        state.entries().put(club, entry.approved(approve));
        save(state);
    }

    /**
     * 管理员撤销某个社团的投稿：删除作品、清掉该作品的点赞，返回被撤销的作品。
     * 投稿截止后（含投票中/结果已出）也允许撤销。
     */
    synchronized Entry withdraw(int club, String video) throws IOException {
        State state = read();
        Entry entry = state.entries().get(club);
        if (entry == null || !entry.video().equals(video)) {
            throw conflict("该作品有更新，请刷新页面后重试");
        }
        state.entries().remove(club);
        state.votes().values().removeIf(clubId -> clubId == club);
        save(new State(state.phase(), state.entries(), state.votes(), state.adjustments()));
        return entry;
    }

    void vote(String account, int club) throws IOException {
        vote(account, "", club);
    }

    synchronized void vote(String account, String rosterKey, int club) throws IOException {
        State state = read();
        Entry entry = state.entries().get(club);
        requireVotingAt(now());
        if (entry == null || !entry.approved()) throw conflict("该作品未开放点赞");
        Integer previous = state.votes().putIfAbsent(state.voteKey(account, rosterKey), club);
        if (previous != null) {
            if (previous == club) return;
            throw conflict("你的账号已为一份作品点赞");
        }
        save(state);
    }

    /**
     * 学生取消自己已经投出的那一票；取消后在投票截止前可以重新点赞（仍然每次只能保留一票）。
     */
    synchronized void cancelVote(String account, String rosterKey) throws IOException {
        State state = read();
        requireVotingAt(now());
        if (state.votes().remove(state.voteKey(account, rosterKey)) == null) throw conflict("你还没有点赞");
        save(state);
    }

    synchronized void adjustVote(String operator, String account, String rosterKey, int club, boolean add)
        throws IOException {
        State state = read();
        String key = state.voteKey(account, rosterKey);
        Instant time = now();
        requireVotingAt(time);
        if (add) {
            Entry entry = state.entries().get(club);
            if (entry == null || !entry.approved()) throw conflict("该作品未开放点赞");
            Integer previous = state.votes().putIfAbsent(key, club);
            if (previous != null) {
                if (previous == club) return;
                throw conflict("该学号已为其他作品点赞，请先撤销原来的点赞");
            }
        } else if (!state.votes().remove(key, club)) {
            throw conflict("这条点赞已变更，请刷新后再试");
        }
        var adjustments = new ArrayList<>(state.adjustments());
        adjustments.add(new VoteAdjustment(time.toString(), operator, key, club, add));
        save(new State(state.phase(), state.entries(), state.votes(), adjustments));
    }

    private void requireVotingAt(Instant time) {
        Phase phase = phaseAt(time);
        if (phase == Phase.RESULTS) throw conflict("点赞已截止");
        if (phase != Phase.VOTING) throw conflict("点赞尚未开放");
    }

    private void save(State state) throws IOException {
        Files.createDirectories(root);
        Path temp = Files.createTempFile(root, "exhibition-", ".tmp");
        try {
            mapper.writeValue(temp.toFile(), state);
            Files.move(
                temp,
                root.resolve("exhibition.json"),
                StandardCopyOption.ATOMIC_MOVE,
                StandardCopyOption.REPLACE_EXISTING
            );
        } finally {
            Files.deleteIfExists(temp);
        }
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
