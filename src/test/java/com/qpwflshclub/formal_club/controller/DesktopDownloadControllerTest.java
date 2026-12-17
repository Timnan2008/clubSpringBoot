package com.qpwflshclub.formal_club.controller;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.attribute.FileTime;
import java.time.Instant;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.context.support.PropertySourcesPlaceholderConfigurer;
import org.springframework.core.env.MapPropertySource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

class DesktopDownloadControllerTest {

    @TempDir
    Path directory;

    @Test
    void servesTheNewestVersionFromTheConfiguredReleaseDirectory() throws Exception {
        write("QingpuWFL-Club-Setup-1.1.5.exe", "old");
        write("QingpuWFL-Club-Setup-1.2.5.exe", "newer");
        write("QingpuWFL-Club-Setup-1.10.0.exe", "newest");
        write("notes.txt", "ignored");
        // 旧文件修改时间更晚也不能盖过版本号更高的安装包。
        Files.setLastModifiedTime(
            directory.resolve("QingpuWFL-Club-Setup-1.2.5.exe"),
            FileTime.from(Instant.parse("2026-01-02T00:00:00Z"))
        );

        var controller = new DesktopDownloadController(directory.toString(), directory);
        ResponseEntity<?> response = controller.download();

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION)).contains(
            "QingpuWFL-Club-Setup-1.10.0.exe"
        );
        assertThat(response.getHeaders().getContentLength()).isEqualTo(6);
        assertThat(response.getHeaders().getContentType()).isEqualTo(
            MediaType.APPLICATION_OCTET_STREAM
        );
    }

    @Test
    void fallsBackToTheDirectoryWhenAConfiguredVersionedFileWasUpgraded() throws Exception {
        write("QingpuWFL-Club-Setup-1.2.5.exe", "current");

        // 旧部署通过 CLUB_DESKTOP_INSTALLER 指向了上一个版本的文件名。
        var controller = new DesktopDownloadController(
            directory.resolve("QingpuWFL-Club-Setup-1.1.5.exe").toString(),
            directory
        );
        ResponseEntity<?> response = controller.download();

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION)).contains(
            "QingpuWFL-Club-Setup-1.2.5.exe"
        );
    }

    @Test
    void explicitInstallerFileWinsOverTheReleaseDirectory() throws Exception {
        write("QingpuWFL-Club-Setup-1.2.5.exe", "newer");
        Path pinned = write("rollback.exe", "pinned");

        var controller = new DesktopDownloadController(pinned.toString(), directory);
        ResponseEntity<?> response = controller.download();

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getFirst(HttpHeaders.CONTENT_DISPOSITION)).contains(
            "rollback.exe"
        );
    }

    @Test
    void resolvesTheRelativeDefaultUnderTheWorkingDirectory() throws Exception {
        Path release = Files.createDirectories(directory.resolve("desktop").resolve("release"));
        Files.writeString(release.resolve("QingpuWFL-Club-Setup-1.2.5.exe"), "current");

        var controller = new DesktopDownloadController("desktop/release", directory);
        ResponseEntity<?> response = controller.download();

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getHeaders().getContentDisposition().getFilename()).isEqualTo(
            "QingpuWFL-Club-Setup-1.2.5.exe"
        );
    }

    @Test
    void springCanCreateTheControllerBeanFromConfiguration() throws Exception {
        write("QingpuWFL-Club-Setup-1.2.5.exe", "current");

        // 有两个构造器时 Spring 不会自动选，漏标 @Autowired 会报 No default constructor found，
        // 整个网站都起不来，所以这里按容器的方式真正创建一次。
        try (var context = new AnnotationConfigApplicationContext()) {
            context
                .getEnvironment()
                .getPropertySources()
                .addFirst(
                    new MapPropertySource(
                        "test",
                        Map.of("club.desktop-installer", directory.toString())
                    )
                );
            context.register(PropertySourcesPlaceholderConfigurer.class);
            context.register(DesktopDownloadController.class);
            context.refresh();

            ResponseEntity<?> response = context
                .getBean(DesktopDownloadController.class)
                .download();

            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
            assertThat(response.getHeaders().getContentDisposition().getFilename()).isEqualTo(
                "QingpuWFL-Club-Setup-1.2.5.exe"
            );
        }
    }

    @Test
    void showsAnExplanatoryPageInsteadOfABare404WhenNoInstallerExists() throws Exception {
        var controller = new DesktopDownloadController(
            directory.resolve("missing").toString(),
            directory
        );
        ResponseEntity<?> response = controller.download();

        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);
        assertThat(response.getHeaders().getContentType()).isEqualTo(
            new MediaType("text", "html", StandardCharsets.UTF_8)
        );
        assertThat(response.getBody().toString())
            .contains("桌面客户端安装包暂未发布")
            .contains("href=\"/\"");
    }

    private Path write(String name, String content) throws Exception {
        Path file = directory.resolve(name);
        Files.writeString(file, content);
        return file;
    }
}
