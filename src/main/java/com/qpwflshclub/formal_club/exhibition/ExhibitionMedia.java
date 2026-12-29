package com.qpwflshclub.formal_club.exhibition;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.rendering.ImageType;
import org.apache.pdfbox.rendering.PDFRenderer;
import org.slf4j.LoggerFactory;

/**
 * 社团评选作品的压缩与预览：
 *
 * <ul>
 *   <li>原始文件统一压成 {@code <id>.zip} 存起来；
 *   <li>图片生成缩小版 JPEG 预览，视频在服务器装了 ffmpeg 时生成低码率 MP4 预览；
 *   <li>PDF / PPT 渲染成逐页 JPEG（{@code <id>-pages/1.jpg}……），网页里像翻照片一样一页页看；
 *   <li>iMovie 工程包（.iMovieMobile，本质是 zip）抽出里面最大的视频素材生成预览；
 *   <li>有人请求原文件时，再从 zip 里单独解压出这一份（缓存到 extracted/）。
 * </ul>
 */
final class ExhibitionMedia {

    static final int IMAGE_MAX_SIDE = 1440;
    static final float IMAGE_QUALITY = 0.82f;

    /** 逐页预览：每页最长边、最多渲染页数、JPEG 质量。 */
    static final int PAGE_MAX_SIDE = 1440;
    static final int PAGE_MAX_PAGES = 30;
    static final int PAGE_DPI = 110;
    static final float PAGE_QUALITY = 0.8f;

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
        BufferedImage rgb = scaleToRgb(image, IMAGE_MAX_SIDE);
        writeJpeg(rgb, target, IMAGE_QUALITY);
    }

    /** 缩放到最长边 maxSide（不放大），透明背景铺白，返回 RGB 图。 */
    private static BufferedImage scaleToRgb(BufferedImage image, int maxSide) {
        int max = Math.max(image.getWidth(), image.getHeight());
        double scale = max > maxSide ? (double) maxSide / max : 1.0;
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
        return rgb;
    }

    private static void writeJpeg(BufferedImage rgb, Path target, float quality) throws IOException {
        Files.createDirectories(target.getParent());
        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpg").next();
        try (ImageOutputStream ios = ImageIO.createImageOutputStream(target.toFile())) {
            writer.setOutput(ios);
            ImageWriteParam param = writer.getDefaultWriteParam();
            param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
            param.setCompressionQuality(quality);
            writer.write(null, new IIOImage(rgb, null, null), param);
        } finally {
            writer.dispose();
        }
    }

    /**
     * 把 PDF 的每一页渲染成 JPEG 存进 pagesDir（1.jpg、2.jpg……），最多 maxPages 页。
     * 返回实际渲染页数。
     */
    static int writePdfPages(Path pdf, Path pagesDir, int maxPages, int dpi) throws IOException {
        try (PDDocument document = Loader.loadPDF(pdf.toFile())) {
            int total = document.getNumberOfPages();
            int count = Math.min(total, maxPages);
            Files.createDirectories(pagesDir);
            PDFRenderer renderer = new PDFRenderer(document);
            for (int i = 0; i < count; i++) {
                BufferedImage page = renderer.renderImageWithDPI(i, dpi, ImageType.RGB);
                BufferedImage rgb = scaleToRgb(page, PAGE_MAX_SIDE);
                writeJpeg(rgb, pagesDir.resolve((i + 1) + ".jpg"), PAGE_QUALITY);
            }
            return count;
        }
    }

    /**
     * PPT / PPTX：先转成 PDF（优先使用配置的 LibreOffice；没配置时尝试 PATH 里的 soffice；
     * Windows 上还可以调用本机 PowerPoint），再逐页渲染成图片。返回页数，失败返回 0。
     */
    static int writeSlidesPages(Path source, String extension, Path pagesDir, String sofficeCommand) {
        Path workDir = null;
        try {
            workDir = Files.createTempDirectory("exhibition-slides-");
            String ext = extension == null || extension.isBlank() ? "pptx" : extension;
            Path input = workDir.resolve("source." + ext);
            Files.copy(source, input, StandardCopyOption.REPLACE_EXISTING);
            Path pdf = null;
            if (sofficeCommand != null && !sofficeCommand.isBlank()) {
                pdf = convertWithSoffice(input, workDir, sofficeCommand);
            }
            if (pdf == null) {
                pdf = convertWithSoffice(input, workDir, "soffice");
            }
            if (pdf == null && isWindows()) {
                pdf = convertWithPowerPoint(input, workDir);
            }
            if (pdf == null) return 0;
            return writePdfPages(pdf, pagesDir, PAGE_MAX_PAGES, PAGE_DPI);
        } catch (Exception e) {
            LoggerFactory.getLogger(ExhibitionMedia.class).warn(
                "Slides preview failed ({}): {}", source, e.toString()
            );
            deleteTreeQuietly(pagesDir);
            return 0;
        } finally {
            deleteTreeQuietly(workDir);
        }
    }

    /** 用 LibreOffice 把幻灯片转成 PDF；找不到命令或失败时返回 null。 */
    private static Path convertWithSoffice(Path input, Path workDir, String command) {
        if (command == null || command.isBlank()) return null;
        String cmd = command.strip();
        if (cmd.contains("\"")) return null;
        try {
            // 每次转换用独立的 LibreOffice 配置目录，避免并发时抢同一个用户配置锁。
            String profile = workDir.resolve("lo-profile").toUri().toString();
            ProcessBuilder pb = new ProcessBuilder(
                cmd, "-env:UserInstallation=" + profile,
                "--headless", "--norestore", "--convert-to", "pdf",
                "--outdir", workDir.toString(), input.toString()
            );
            pb.redirectErrorStream(true);
            Process process = pb.start();
            try (InputStream log = process.getInputStream()) {
                log.readAllBytes();
            }
            if (!process.waitFor(5, TimeUnit.MINUTES)) {
                process.destroyForcibly();
                return null;
            }
            if (process.exitValue() != 0) return null;
            Path pdf = workDir.resolve("source.pdf");
            return Files.isRegularFile(pdf) && Files.size(pdf) > 0 ? pdf : null;
        } catch (Exception e) {
            LoggerFactory.getLogger(ExhibitionMedia.class).warn(
                "LibreOffice conversion failed ({}): {}", cmd, e.toString()
            );
            return null;
        }
    }

    private static boolean isWindows() {
        return System.getProperty("os.name", "").toLowerCase(Locale.ROOT).contains("win");
    }

    /**
     * Windows + 已安装 PowerPoint 时，用 COM 把幻灯片另存为 PDF。
     * 这里用 VBScript 调 COM：比 PowerShell 更少依赖环境配置。
     */
    private static Path convertWithPowerPoint(Path input, Path workDir) {
        try {
            Path script = workDir.resolve("convert-slides.vbs");
            Path pdf = workDir.resolve("source.pdf");
            String vbs = String.join("\r\n",
                "On Error Resume Next",
                "Set app = CreateObject(\"PowerPoint.Application\")",
                "If Err.Number <> 0 Then WScript.Quit 3",
                "Set pres = app.Presentations.Open(WScript.Arguments(0), True, False, False)",
                "If Err.Number <> 0 Then",
                "  app.Quit",
                "  WScript.Quit 4",
                "End If",
                "pres.SaveAs WScript.Arguments(1), 32",
                "errNum = Err.Number",
                "pres.Close",
                "app.Quit",
                "If errNum <> 0 Then WScript.Quit 5",
                "WScript.Quit 0",
                ""
            );
            Files.writeString(script, vbs, StandardCharsets.US_ASCII);
            ProcessBuilder pb = new ProcessBuilder(
                "cscript", "//nologo", script.toString(), input.toString(), pdf.toString()
            );
            pb.redirectErrorStream(true);
            Process process = pb.start();
            try (InputStream log = process.getInputStream()) {
                log.readAllBytes();
            }
            if (!process.waitFor(5, TimeUnit.MINUTES)) {
                process.destroyForcibly();
                return null;
            }
            if (process.exitValue() != 0) return null;
            return Files.isRegularFile(pdf) && Files.size(pdf) > 0 ? pdf : null;
        } catch (Exception e) {
            LoggerFactory.getLogger(ExhibitionMedia.class).warn(
                "PowerPoint conversion failed: {}", e.toString()
            );
            return null;
        }
    }

    /**
     * iMovie 工程（.iMovieMobile 是 zip）：抽出里面最大的视频素材生成 MP4 预览。
     * 服务器有 ffmpeg 时压成低码率；没有 ffmpeg 时若素材本身是 MP4 就直接拿来用。
     */
    static boolean writeIMoviePreview(Path zipSource, Path target, String ffmpegCommand) {
        Path temp = null;
        try (ZipFile zf = new ZipFile(zipSource.toFile())) {
            ZipEntry best = null;
            long bestSize = -1;
            String bestName = "";
            Enumeration<? extends ZipEntry> entries = zf.entries();
            while (entries.hasMoreElements()) {
                ZipEntry entry = entries.nextElement();
                if (entry.isDirectory()) continue;
                String name = entry.getName().toLowerCase(Locale.ROOT);
                if (name.contains("__macosx")) continue;
                boolean video =
                    name.endsWith(".mp4") || name.endsWith(".mov") || name.endsWith(".m4v") ||
                    name.endsWith(".mpg") || name.endsWith(".mpeg");
                if (!video) continue;
                long size = entry.getSize() < 0 ? 0 : entry.getSize();
                if (best == null || size > bestSize) {
                    best = entry;
                    bestSize = size;
                    bestName = name;
                }
            }
            if (best == null) return false;
            String ext = bestName.substring(bestName.lastIndexOf('.') + 1).replaceAll("[^a-z0-9]", "");
            if (ext.isEmpty()) ext = "bin";
            temp = Files.createTempFile("imovie-", "." + ext);
            try (InputStream in = zf.getInputStream(best)) {
                Files.copy(in, temp, StandardCopyOption.REPLACE_EXISTING);
            }
            Files.createDirectories(target.getParent());
            if (ffmpegCommand != null && !ffmpegCommand.isBlank() &&
                writeVideoPreview(temp, target, ffmpegCommand)) {
                return true;
            }
            if ("mp4".equals(ext)) {
                Files.copy(temp, target, StandardCopyOption.REPLACE_EXISTING);
                return target.toFile().length() > 0;
            }
            return false;
        } catch (Exception e) {
            LoggerFactory.getLogger(ExhibitionMedia.class).warn(
                "iMovie preview failed ({}): {}", zipSource, e.toString()
            );
            deleteQuietly(target);
            return false;
        } finally {
            deleteQuietly(temp);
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

    /** 递归删除目录，忽略不存在与删除失败。 */
    static void deleteTreeQuietly(Path dir) {
        if (dir == null || !Files.exists(dir)) return;
        try (Stream<Path> walk = Files.walk(dir)) {
            walk.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException ignored) {}
            });
        } catch (IOException ignored) {}
    }
}
