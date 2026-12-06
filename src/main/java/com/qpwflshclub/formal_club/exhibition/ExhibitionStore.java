package com.qpwflshclub.formal_club.exhibition;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.nio.file.*;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ExhibitionStore {

    public enum Phase {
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
    }

    public record State(Phase phase, Map<Integer, Entry> entries, Map<String, Integer> votes) {
        Phase effectivePhase(Instant now, Instant deadline) {
            return phase == Phase.SUBMISSION && !now.isBefore(deadline) ? Phase.REVIEW : phase;
        }
    }

    private final ObjectMapper mapper;
    private final Path root;
    final Instant deadline;

    public ExhibitionStore(
        ObjectMapper mapper,
        @Value("${club.exhibition-dir:./data/club-exhibition-2026}") String root,
        @Value("${club.exhibition-deadline:2026-12-13T16:00:00Z}") String deadline
    ) {
        this.mapper = mapper;
        this.root = Path.of(root).toAbsolutePath().normalize();
        this.deadline = Instant.parse(deadline);
    }

    public synchronized State read() throws IOException {
        Path path = root.resolve("exhibition.json");
        return Files.exists(path)
            ? mapper.readValue(path.toFile(), State.class)
            : new State(Phase.SUBMISSION, new LinkedHashMap<>(), new LinkedHashMap<>());
    }

    Path video(String id) {
        return file(id, ExhibitionFile.VIDEO);
    }

    Path file(String id, ExhibitionFile format) {
        return root.resolve(id + "." + format.extension);
    }

    Path stagingFile() throws IOException {
        Files.createDirectories(root);
        return Files.createTempFile(root, "upload-", ".part");
    }

    synchronized Entry submit(Entry entry, Instant receivedAt, boolean canManageClub)
        throws IOException {
        State state = read();
        if (state.phase() != Phase.SUBMISSION || !receivedAt.isBefore(deadline)) {
            throw conflict("作品提交已截止");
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
        requireReviewPhase(state);
        Entry entry = state.entries().get(club);
        if (entry == null || !entry.video().equals(video)) {
            throw conflict("该作品有更新，请刷新页面后重新审核");
        }
        state.entries().put(club, entry.approved(approve));
        save(state);
    }

    synchronized void advance(Phase next) throws IOException {
        State state = read();
        Phase current = state.effectivePhase(Instant.now(), deadline);
        if (next == current) return;
        if (current == Phase.REVIEW && next == Phase.VOTING) {
            if (state.entries().values().stream().noneMatch(Entry::approved)) {
                throw conflict("至少需要审核通过一份作品");
            }
        } else if (
            !(current == Phase.SUBMISSION && next == Phase.REVIEW) &&
            !(current == Phase.VOTING && next == Phase.RESULTS)
        ) {
            throw conflict("当前阶段不能执行此操作");
        }
        save(new State(next, state.entries(), state.votes()));
    }

    synchronized void vote(String account, int club) throws IOException {
        State state = read();
        Entry entry = state.entries().get(club);
        if (state.phase() != Phase.VOTING) throw conflict("当前未开放投票");
        if (entry == null || !entry.approved()) throw conflict("该作品未开放投票");
        Integer previous = state.votes().putIfAbsent(account, club);
        if (previous != null) {
            if (previous == club) return;
            throw conflict("你的账号已投过票");
        }
        save(state);
    }

    private void requireReviewPhase(State state) {
        if (state.phase() == Phase.VOTING || state.phase() == Phase.RESULTS) {
            throw conflict("投票开始后已锁定作品");
        }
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
