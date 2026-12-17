package com.qpwflshclub.formal_club.controller;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.FileSystemResource;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * 下载 Windows 桌面客户端安装包。
 *
 * <p>安装包体积较大，不打进 JAR；默认读取项目内的打包产物，部署时可通过
 * {@code CLUB_DESKTOP_INSTALLER} 环境变量指定服务器上的实际路径（安装包文件或所在目录）。
 * 配置的是目录时自动选择版本最新的 {@code QingpuWFL-Club-Setup-*.exe}，因此客户端升级版本后
 * 不需要再改代码里的文件名；配置的是旧版本文件名时，会回退到同目录里最新的安装包。
 */
@RestController
public class DesktopDownloadController {

    /** 安装包文件名前缀，与 desktop/package.json 中 nsis.artifactName 保持一致。 */
    private static final String INSTALLER_PREFIX = "QingpuWFL-Club-Setup-";

    private static final Pattern INSTALLER_VERSION = Pattern.compile(
        "Setup-(\\d+(?:\\.\\d+)*)",
        Pattern.CASE_INSENSITIVE
    );

    private static final String UNAVAILABLE_PAGE = """
    <!doctype html>
    <html lang="zh-CN">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>安装包暂未发布 · 青浦世外社团</title>
        <style>
          :root { color-scheme: light dark; font: 15px/1.7 system-ui, "Microsoft YaHei UI", "PingFang SC", sans-serif; }
          body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px; box-sizing: border-box; }
          main { max-width: 460px; }
          h1 { font-size: 22px; line-height: 1.35; margin: 0 0 12px; }
          p { margin: 0 0 12px; }
          p.en { opacity: .7; }
          a { color: inherit; }
        </style>
      </head>
      <body>
        <main>
          <h1>桌面客户端安装包暂未发布</h1>
          <p>服务器上还没有找到 Windows 安装包，请稍后重试。如果一直看到这个页面，请联系社团管理员。</p>
          <p class="en" lang="en">The Windows installer is not available on this server yet. Please try again later.</p>
          <p><a href="/">返回首页</a></p>
        </main>
      </body>
    </html>
    """;

    private final Path configured;

    private final Path workingDirectory;

    /** 有多个构造器时 Spring 不会自动选，必须标出用于注入的那一个。 */
    @org.springframework.beans.factory.annotation.Autowired
    public DesktopDownloadController(
        @Value("${club.desktop-installer:desktop/release}") String installer
    ) {
        this(installer, Path.of("").toAbsolutePath());
    }

    /** 测试用：允许指定相对路径解析时使用的工作目录。 */
    DesktopDownloadController(String installer, Path workingDirectory) {
        this.workingDirectory = workingDirectory.toAbsolutePath().normalize();
        Path path = Path.of(installer);
        this.configured = (
            path.isAbsolute() ? path : this.workingDirectory.resolve(path)
        ).normalize();
    }

    @GetMapping("/download/desktop")
    public ResponseEntity<?> download() throws IOException {
        Path installer = locateInstaller();
        if (installer == null) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND)
                .contentType(new MediaType("text", "html", StandardCharsets.UTF_8))
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body(UNAVAILABLE_PAGE);
        }
        return ResponseEntity.ok()
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition.attachment()
                    .filename(installer.getFileName().toString(), StandardCharsets.UTF_8)
                    .build()
                    .toString()
            )
            .header(HttpHeaders.CACHE_CONTROL, "no-store")
            .contentType(MediaType.APPLICATION_OCTET_STREAM)
            .contentLength(Files.size(installer))
            .body(new FileSystemResource(installer));
    }

    /** 显式配置的安装包优先；否则在候选目录中取版本最新的安装包。 */
    private Path locateInstaller() throws IOException {
        if (Files.isRegularFile(configured)) {
            return configured;
        }
        Path best = null;
        for (Path directory : candidateDirectories()) {
            Path candidate = newestInstaller(directory);
            if (candidate == null) {
                continue;
            }
            int order = best == null ? 1 : compareVersions(versionOf(candidate), versionOf(best));
            if (order > 0 || (order == 0 && isNewer(candidate, best))) {
                best = candidate;
            }
        }
        return best;
    }

    private List<Path> candidateDirectories() {
        List<Path> directories = new ArrayList<>();
        addDirectory(directories, configured);
        addDirectory(directories, configured.getParent());
        addDirectory(directories, workingDirectory.resolve("desktop").resolve("release"));
        return directories;
    }

    private static void addDirectory(List<Path> directories, Path directory) {
        if (directory == null || !Files.isDirectory(directory) || directories.contains(directory)) {
            return;
        }
        directories.add(directory);
    }

    private static Path newestInstaller(Path directory) throws IOException {
        if (!Files.isDirectory(directory)) {
            return null;
        }
        Path best = null;
        try (Stream<Path> entries = Files.list(directory)) {
            for (Path entry : (Iterable<Path>) entries::iterator) {
                String name = entry.getFileName().toString();
                if (
                    !name.regionMatches(true, 0, INSTALLER_PREFIX, 0, INSTALLER_PREFIX.length()) ||
                    !name.toLowerCase(Locale.ROOT).endsWith(".exe") ||
                    !Files.isRegularFile(entry)
                ) {
                    continue;
                }
                if (best == null) {
                    best = entry;
                    continue;
                }
                int order = compareVersions(versionOf(entry), versionOf(best));
                if (order > 0 || (order == 0 && isNewer(entry, best))) {
                    best = entry;
                }
            }
        }
        return best;
    }

    private static boolean isNewer(Path candidate, Path current) throws IOException {
        if (current == null) {
            return true;
        }
        FileTime candidateTime = Files.getLastModifiedTime(candidate);
        return candidateTime.compareTo(Files.getLastModifiedTime(current)) > 0;
    }

    private static int[] versionOf(Path installer) {
        Matcher matcher = INSTALLER_VERSION.matcher(installer.getFileName().toString());
        if (!matcher.find()) {
            return new int[0];
        }
        String[] parts = matcher.group(1).split("\\.");
        int[] version = new int[parts.length];
        for (int i = 0; i < parts.length; i++) {
            try {
                version[i] = Integer.parseInt(parts[i]);
            } catch (NumberFormatException ignored) {
                version[i] = 0;
            }
        }
        return version;
    }

    private static int compareVersions(int[] left, int[] right) {
        int length = Math.max(left.length, right.length);
        for (int i = 0; i < length; i++) {
            int a = i < left.length ? left[i] : 0;
            int b = i < right.length ? right[i] : 0;
            if (a != b) {
                return Integer.compare(a, b);
            }
        }
        return 0;
    }
}
