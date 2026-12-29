package com.qpwflshclub.formal_club.exhibition;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HexFormat;
import java.util.Locale;
import java.util.Objects;

public enum ExhibitionFile {
    VIDEO("mp4", "video/mp4", false),
    MOV("mov", "video/quicktime", false),
    IMAGE("jpg", "image/jpeg", false),
    PNG("png", "image/png", false),
    PDF("pdf", "application/pdf", false),
    SLIDES(
        "pptx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        true
    ),
    PPT("ppt", "application/vnd.ms-powerpoint", true),
    IMOVIE("imoviemobile", "application/octet-stream", true),
    ORIGINAL("bin", "application/octet-stream", true);

    final String extension;
    final String contentType;
    final boolean attachment;

    ExhibitionFile(String extension, String contentType, boolean attachment) {
        this.extension = extension;
        this.contentType = contentType;
        this.attachment = attachment;
    }

    /** 是否有详情页/在线预览入口（ORIGINAL 只能下载原文件）。 */
    public boolean onlinePreview() {
        return this != ORIGINAL;
    }

    /** PDF / PPT 这类可以渲染成逐页图片的文档。 */
    public boolean pagePreview() {
        return this == PDF || this == SLIDES || this == PPT;
    }

    /** iMovie 工程包：本质是 zip，里面带着视频素材；预览时抽出里面最大的视频再压缩。 */
    public boolean imovie() {
        return this == IMOVIE;
    }

    public boolean inlineImage() {
        return this == IMAGE || this == PNG;
    }

    public boolean pdf() {
        return this == PDF;
    }

    public boolean video() {
        return this == VIDEO || this == MOV;
    }

    /**
     * 早期上传时还没有识别 PDF，作品被记成 ORIGINAL（原文件名还在）。
     * 读取时按原始文件名补认回来，已上传的 PDF 也能在线查看。
     */
    static ExhibitionFile correctLegacy(ExhibitionFile format, String originalName) {
        if (format == null) return VIDEO;
        String lower = Objects.toString(originalName, "").toLowerCase(Locale.ROOT);
        if (format != ORIGINAL) return format;
        if (lower.endsWith(".pdf")) return PDF;
        if (lower.endsWith(".mov")) return MOV;
        if (lower.endsWith(".mp4") || lower.endsWith(".m4v")) return VIDEO;
        if (lower.endsWith(".pptx") || lower.endsWith(".pptm")) return SLIDES;
        if (lower.endsWith(".ppt")) return PPT;
        if (lower.endsWith(".imoviemobile")) return IMOVIE;
        return format;
    }

    /** 可以在上传时生成缩小版预览的图片格式。 */
    public boolean previewImage() {
        return this == IMAGE || this == PNG;
    }

    /** 可以用 ffmpeg 生成小视频预览的格式。 */
    public boolean previewVideo() {
        return this == VIDEO || this == MOV;
    }

    /** 预览文件扩展名；没有预览的格式返回 null。逐页图片预览走 previewPage 目录，不在这里。 */
    public String previewExtension() {
        if (previewImage()) return "jpg";
        if (previewVideo() || imovie()) return "mp4";
        return null;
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
        // QuickTime .mov：ftyp 头或扩展名；H.264/HEVC 都由 ffmpeg 转出 MP4 预览
        if (lower.endsWith(".mov") && signature.length() >= 16 && signature.startsWith("66747970", 8)) {
            return MOV;
        }
        if (lower.endsWith(".mov")) return MOV;
        // %PDF- 文件头：25 50 44 46，不依赖扩展名，改名的 PDF 也能在线预览
        if (signature.startsWith("25504446")) {
            return PDF;
        }
        if (lower.endsWith(".pptx") || lower.endsWith(".pptm")) return SLIDES;
        if (lower.endsWith(".ppt")) return PPT;
        if (lower.endsWith(".imoviemobile")) return IMOVIE;
        return ORIGINAL;
    }
}
