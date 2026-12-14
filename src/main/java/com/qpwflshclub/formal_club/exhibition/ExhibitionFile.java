package com.qpwflshclub.formal_club.exhibition;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;

public enum ExhibitionFile {
    VIDEO("mp4", "video/mp4", false),
    IMAGE("jpg", "image/jpeg", false),
    PNG("png", "image/png", false),
    PDF("pdf", "application/pdf", true),
    SLIDES(
        "pptx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        true
    ),
    ORIGINAL("bin", "application/octet-stream", true);

    final String extension;
    final String contentType;
    final boolean attachment;

    ExhibitionFile(String extension, String contentType, boolean attachment) {
        this.extension = extension;
        this.contentType = contentType;
        this.attachment = attachment;
    }

    public boolean onlinePreview() {
        return !attachment;
    }

    public boolean inlineImage() {
        return this == IMAGE || this == PNG;
    }

    static ExhibitionFile detect(Path file, String name) throws IOException {
        String lower = Objects.toString(name, "").toLowerCase(Locale.ROOT);
        String signature;
        try (var stream = Files.newInputStream(file)) {
            signature = HexFormat.of().formatHex(stream.readNBytes(12));
        }
        if (
            lower.endsWith(".mp4") &&
            signature.length() >= 16 &&
            signature.startsWith("66747970", 8)
        ) {
            return VIDEO;
        }
        if ((lower.endsWith(".jpg") || lower.endsWith(".jpeg")) && signature.startsWith("ffd8ff")) {
            return IMAGE;
        }
        if (lower.endsWith(".png") && signature.startsWith("89504e470d0a1a0a")) {
            return PNG;
        }
        return ORIGINAL;
    }
}
