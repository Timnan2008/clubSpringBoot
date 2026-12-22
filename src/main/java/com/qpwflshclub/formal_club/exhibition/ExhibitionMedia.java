package com.qpwflshclub.formal_club.exhibition;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Enumeration;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import org.slf4j.LoggerFactory;

/**
 * 社团评选作品的压缩与解压：
 *
 * <ul>
 *   <li>原始文件统一压成 {@code <id>.zip} 存起来；
 *   <li>图片生成缩小版 JPEG 预览，视频在服务器装了 ffmpeg 时生成低码率 MP4 预览；
 *   <li>有人请求原文件时，再从 zip 里单独解压出这一份（缓存到 extracted/）。
 * </ul>
 */
final class ExhibitionMedia {

    static final int IMAGE_MAX_SIDE = 1440;
    static final float IMAGE_QUALITY = 0.82f;

    private ExhibitionMedia() {}

    /** 把上传的原始文件打包成一个 zip（压缩存储）。 */
    static void compressOriginal(Path source, Path zip, String entryName) throws IOException {
        Files.createDirectories(zip.getParent());
        try (ZipOutputStream out = new ZipOutputStream(Files.newOutputStream(zip))) {
            out.putNextEntry(new ZipEntry(entryName));
            Files.copy(source, out);
            out.closeEntry();
        }
    }

    /** 图片：等比缩到最长边 1440，重新编码成 JPEG。 */
    static void writeImagePreview(Path source, Path target) throws IOException {
        BufferedImage image = ImageIO.read(source.toFile());
        if (image == null) throw new IOException("无法读取图片");
        int max = Math.max(image.getWidth(), image.getHeight());
        double scale = max > IMAGE_MAX_SIDE ? (double) IMAGE_MAX_SIDE / max : 1.0;
        int w = Math.max(1, (int) Math.round(image.getWidth() * scale));
        int h = Math.max(1, (int) Math.round(image.getHeight() * scale));
        BufferedImage rgb = new BufferedImage(w, h, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = rgb.createGraphics();
        try {
            // 透明背景铺白，避免 PNG 转 JPEG 后变黑
            g.setColor(Color.WHITE);
            g.fillRect(0, 0, w, h);
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
            g.drawImage(image, 0, 0, w, h, null);
        } finally {
            g.dispose();
        }
        Files.createDirectories(target.getParent());
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpg").next();
        try (ImageOutputStream ios = ImageIO.createImageOutputStream(target.toFile())) {
            writer.setOutput(ios);
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(IMAGE_QUALITY);
            writer.write(null, new IIOImage(rgb, null, null), param);
        } finally {
            writer.dispose();
        }
    }

    /**
     * 视频：服务器有 ffmpeg 时转成 720p 左右的低码率 MP4。没有 ffmpeg 或转码失败则返回 false，
     * 页面直接回退到原始视频（不报错）。
     */
    static boolean writeVideoPreview(Path source, Path target, String ffmpegCommand) {
        if (ffmpegCommand == null || ffmpegCommand.isBlank()) return false;
        String command = ffmpegCommand.strip(); // 可以带路径，也可以只是 ffmpeg
        if (command.contains("\"")) return false;
        try {
            Files.createDirectories(target.getParent());
            Files.deleteIfExists(target);
            ProcessBuilder pb = new ProcessBuilder(
                command,
                "-y", "-hide_banner", "-loglevel", "error",
                "-i", source.toAbsolutePath().toString(),
                "-vf", "scale='min(1280,iw)':-2",
                "-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
                "-c:a", "aac", "-b:a", "96k",
                "-movflags", "+faststart",
                target.toAbsolutePath().toString()
            );
            pb.redirectErrorStream(true);
            Process process = pb.start();
            try (InputStream log = process.getInputStream()) {
                log.readAllBytes(); // 不让进程输出把管道堵住
            }
            if (!process.waitFor(10, TimeUnit.MINUTES)) {
                process.destroyForcibly();
                Files.deleteIfExists(target);
                return false;
            }
            if (process.exitValue() != 0 || !Files.isRegularFile(target) || Files.size(target) == 0) {
                Files.deleteIfExists(target);
                return false;
            }
            return true;
        } catch (Exception e) {
            LoggerFactory.getLogger(ExhibitionMedia.class).warn(
                "Video preview failed ({}): {}", command, e.toString()
            );
            try {
                Files.deleteIfExists(target);
            } catch (IOException ignored) {}
            return false;
        }
    }

    /**
     * 从 zip 里单独解压一个条目到 target。target 已存在就直接复用。
     * zip 不存在或没有预览时返回 null。
     */
    static Path extractOriginal(Path zip, Path target) throws IOException {
        if (!Files.isRegularFile(zip)) return null;
        if (Files.isRegularFile(target) && Files.size(target) > 0) return target;
        Files.createDirectories(target.getParent());
        Path temp = Files.createTempFile(target.getParent(), "extract-", ".part");
        try (ZipFile zf = new ZipFile(zip.toFile())) {
            Enumeration<? extends ZipEntry> entries = zf.entries();
            ZipEntry only = null;
            while (entries.hasMoreElements()) {
                ZipEntry e = entries.nextElement();
                if (!e.isDirectory()) {
                    only = e;
                    break;
                }
            }
            if (only == null) {
                Files.deleteIfExists(temp);
                return null;
            }
            try (InputStream in = zf.getInputStream(only)) {
                Files.copy(in, temp, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            Files.deleteIfExists(temp);
            throw e;
        }
        Files.move(temp, target, StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        return target;
    }

    /** 小工具：按扩展名猜图片 MediaType 不需要了——预览统一 jpeg；这里留给测试与日志。 */
    static String lower(String s) {
        return s == null ? "" : s.toLowerCase(Locale.ROOT);
    }

    /** 删除文件，忽略不存在与删除失败。 */
    static void deleteQuietly(Path path) {
        if (path == null) return;
        try {
            Files.deleteIfExists(path);
        } catch (IOException ignored) {}
    }
}
