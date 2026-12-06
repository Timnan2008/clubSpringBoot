package com.qpwflshclub.formal_club.exhibition;

import com.qpwflshclub.formal_club.social.MediaCompression;
import com.qpwflshclub.formal_club.social.service.SchoolAccounts;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.Locale;
import java.util.Objects;
import java.util.zip.ZipException;
import java.util.zip.ZipFile;

public enum ExhibitionFile {
    VIDEO("mp4", "video/mp4", "视频"),
    IMAGE("jpg", "image/jpeg", "图片"),
    PDF("pdf", "application/pdf", "PDF"),
    SLIDES(
        "pptx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        "PPTX"
    );

    final String extension;
    final String contentType;
    final String label;

    ExhibitionFile(String extension, String contentType, String label) {
        this.extension = extension;
        this.contentType = contentType;
        this.label = label;
    }

    public String label() {
        return label;
    }

    static ExhibitionFile fromName(String filename) {
        String name = Objects.toString(filename, "").toLowerCase(Locale.ROOT);
        return switch (name.substring(name.lastIndexOf('.') + 1)) {
            case "mp4", "mov" -> VIDEO;
            case "jpg", "jpeg", "png" -> IMAGE;
            case "pdf" -> PDF;
            case "pptx" -> SLIDES;
            default -> throw SchoolAccounts.error(400, "支持 MP4、MOV、PPTX、PDF、JPG 和 PNG");
        };
    }

    void prepare(Path source, Path target) throws IOException {
        switch (this) {
            case VIDEO -> {
                requireSignature(source, 4, "ftyp");
                MediaCompression.video(source, target);
            }
            case IMAGE -> {
                if (Files.size(source) > 20L * 1024 * 1024) {
                    throw SchoolAccounts.error(400, "图片不能超过 20 MB");
                }
                Files.write(
                    target,
                    MediaCompression.image(Files.readAllBytes(source), 2400, false)
                );
            }
            case PDF -> {
                requireSignature(source, 0, "%PDF-");
                Files.move(source, target);
            }
            case SLIDES -> {
                try (var zip = new ZipFile(source.toFile())) {
                    if (
                        zip.getEntry("[Content_Types].xml") == null ||
                        zip.getEntry("ppt/presentation.xml") == null
                    ) {
                        throw SchoolAccounts.error(400, "无法读取 PPTX，请用 PowerPoint 重新保存");
                    }
                } catch (ZipException e) {
                    throw SchoolAccounts.error(400, "无法读取 PPTX，请用 PowerPoint 重新保存");
                }
                Files.move(source, target);
            }
        }
    }

    private void requireSignature(Path file, int offset, String signature) throws IOException {
        try (var stream = Files.newInputStream(file)) {
            stream.skipNBytes(Math.min(offset, Files.size(file)));
            var header = new String(
                stream.readNBytes(signature.length()),
                StandardCharsets.US_ASCII
            );
            if (!header.equals(signature)) throw SchoolAccounts.error(
                400,
                "文件内容与所选格式不符"
            );
        }
    }
}
