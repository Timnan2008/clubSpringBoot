package com.qpwflshclub.formal_club.exhibition;

import java.awt.Color;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.io.StringReader;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.Enumeration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.ImageOutputStream;
import javax.xml.parsers.DocumentBuilderFactory;
import org.apache.pdfbox.Loader;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;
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
     * iMovie 工程（.iMovieMobile 是 zip）：优先按 iMovieMobileProject.plist 的时间线把各片段
     * 拼成一段预览；没有 ffmpeg 或解析失败时，退回抽出里面最大的视频素材。
     */
    static boolean writeIMoviePreview(Path zipSource, Path target, String ffmpegCommand) {
        Path temp = null;
        try (ZipFile zf = new ZipFile(zipSource.toFile())) {
            // 先试时间线拼接（需要 ffmpeg）
            Path timelineWork = Files.createTempDirectory("imovie-timeline-");
            try {
                if (writeIMovieTimeline(zf, target, timelineWork, ffmpegCommand)) return true;
            } finally {
                deleteTreeQuietly(timelineWork);
            }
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

    private record IMovieClip(String entryName, boolean image, double start, double duration, int offset) {}

    /** 按 iMovieMobileProject.plist 的 editList 拼出预览（视频片段剪切 + 图片停留 + 背景音乐）。 */
    private static boolean writeIMovieTimeline(
        ZipFile zf, Path target, Path workDir, String ffmpegCommand
    ) {
        if (ffmpegCommand == null || ffmpegCommand.isBlank()) return false;
        String command = ffmpegCommand.strip();
        if (command.contains("\"")) return false;
        try {
            List<IMovieClip> clips = readIMovieTimeline(zf);
            if (clips.isEmpty()) {
                LoggerFactory.getLogger(ExhibitionMedia.class).warn(
                    "iMovie timeline: no clips parsed from plist"
                );
                return false;
            }
            LoggerFactory.getLogger(ExhibitionMedia.class).info(
                "iMovie timeline: {} clips",
                clips.size()
            );
            List<String> cmd = new ArrayList<>();
            cmd.add(command);
            cmd.addAll(List.of("-y", "-hide_banner", "-loglevel", "error"));
            List<IMovieClip> used = new ArrayList<>();
            int index = 0;
            for (IMovieClip clip : clips) {
                ZipEntry entry = zf.getEntry(clip.entryName());
                if (entry == null) continue;
                String ext = extensionOf(clip.entryName());
                Path out = workDir.resolve("clip" + index + "." + ext);
                try (InputStream in = zf.getInputStream(entry)) {
                    Files.copy(in, out, StandardCopyOption.REPLACE_EXISTING);
                }
                if (clip.image()) {
                    cmd.addAll(List.of("-loop", "1", "-framerate", "30",
                        "-t", fmt(clip.duration()), "-i", out.toString()));
                } else {
                    cmd.addAll(List.of("-ss", fmt(clip.start()),
                        "-t", fmt(clip.duration()), "-i", out.toString()));
                }
                used.add(clip);
                index++;
            }
            if (used.isEmpty()) return false;

            Path audioPath = null;
            String audioName = largestAudioEntry(zf);
            if (audioName != null) {
                ZipEntry ae = zf.getEntry(audioName);
                if (ae != null) {
                    audioPath = workDir.resolve("music." + extensionOf(audioName));
                    try (InputStream in = zf.getInputStream(ae)) {
                        Files.copy(in, audioPath, StandardCopyOption.REPLACE_EXISTING);
                    }
                    cmd.addAll(List.of("-stream_loop", "-1", "-i", audioPath.toString()));
                }
            }

            int n = used.size();
            double total = used.stream().mapToDouble(IMovieClip::duration).sum();
            StringBuilder filter = new StringBuilder();
            for (int i = 0; i < n; i++) {
                filter.append('[').append(i).append(":v]");
                if (used.get(i).image()) {
                    filter.append("scale=1280:720:force_original_aspect_ratio=decrease,")
                        .append("pad=1280:720:(ow-iw)/2:(oh-ih)/2:color=black,fps=30,setsar=1,")
                        .append("format=yuv420p,setpts=PTS-STARTPTS[v").append(i).append("];");
                } else {
                    filter.append("scale='min(1280,iw)':-2,fps=30,setsar=1,")
                        .append("format=yuv420p,setpts=PTS-STARTPTS[v").append(i).append("];");
                }
            }
            for (int i = 0; i < n; i++) filter.append("[v").append(i).append(']');
            filter.append("concat=n=").append(n).append(":v=1:a=0[vout]");
            if (audioPath != null) {
                filter.append(";[").append(n).append(":a]volume=0.35,atrim=0:")
                    .append(fmt(total)).append(",asetpts=PTS-STARTPTS[aout]");
            }
            cmd.addAll(List.of("-filter_complex", filter.toString(), "-map", "[vout]"));
            if (audioPath != null) cmd.addAll(List.of("-map", "[aout]"));
            cmd.addAll(List.of("-c:v", "libx264", "-preset", "veryfast", "-crf", "28",
                "-pix_fmt", "yuv420p"));
            if (audioPath != null) cmd.addAll(List.of("-c:a", "aac", "-b:a", "96k"));
            cmd.addAll(List.of("-shortest", "-movflags", "+faststart",
                target.toAbsolutePath().toString()));

            ProcessBuilder pb = new ProcessBuilder(cmd);
            pb.redirectErrorStream(true);
            Process process = pb.start();
            String output;
            try (InputStream log = process.getInputStream()) {
                output = new String(log.readAllBytes(), StandardCharsets.UTF_8);
            }
            if (!process.waitFor(10, TimeUnit.MINUTES)) {
                process.destroyForcibly();
                LoggerFactory.getLogger(ExhibitionMedia.class).warn("iMovie timeline ffmpeg timed out");
                return false;
            }
            if (process.exitValue() != 0) {
                LoggerFactory.getLogger(ExhibitionMedia.class).warn(
                    "iMovie timeline ffmpeg exit {}: {}", process.exitValue(),
                    output.length() > 600 ? output.substring(output.length() - 600) : output
                );
                return false;
            }
            return Files.isRegularFile(target) && Files.size(target) > 0;
        } catch (Exception e) {
            LoggerFactory.getLogger(ExhibitionMedia.class).warn(
                "iMovie timeline preview failed: {}", e.toString()
            );
            deleteQuietly(target);
            return false;
        }
    }

    private static List<IMovieClip> readIMovieTimeline(ZipFile zf) throws Exception {
        ZipEntry plistEntry = null;
        Enumeration<? extends ZipEntry> entries = zf.entries();
        while (entries.hasMoreElements()) {
            ZipEntry e = entries.nextElement();
            if (e.getName().equalsIgnoreCase("iMovieMobileProject.plist")) {
                plistEntry = e;
                break;
            }
        }
        if (plistEntry == null) return List.of();
        DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
        try {
            factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
        } catch (Exception ignored) {}
        try {
            factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
        } catch (Exception ignored) {}
        try {
            factory.setFeature("http://apache.org/xml/features/nonvalidating/load-external-dtd", false);
        } catch (Exception ignored) {}
        factory.setXIncludeAware(false);
        factory.setExpandEntityReferences(false);
        Document doc;
        try (InputStream in = zf.getInputStream(plistEntry)) {
            // plist 自带标准 DOCTYPE；屏蔽外部 DTD 加载，避免联网。
            var builder = factory.newDocumentBuilder();
            builder.setEntityResolver((publicId, systemId) -> new InputSource(new StringReader("")));
            doc = builder.parse(in);
        }
        Element rootDict = firstElementChild(doc.getDocumentElement(), "dict");
        if (rootDict == null) return List.of();
        Map<String, Element> root = plistDict(rootDict);
        double fps = parseDouble(text(root.get("maxClipSourceFrameRate")), 30.0);
        if (fps <= 0) fps = 30.0;
        Element editInfoEl = root.get("editInfo");
        if (editInfoEl == null) return List.of();
        Map<String, Element> editInfo = plistDict(editInfoEl);
        Element editListEl = editInfo.get("editList");
        if (editListEl == null) return List.of();

        List<IMovieClip> raw = new ArrayList<>();
        String[] assets = zf.stream().map(ZipEntry::getName).toArray(String[]::new);
        for (Element item : plistArray(editListEl)) {
            Map<String, Element> d = plistDict(item);
            int type = parseInt(text(d.get("clipType")), -1);
            if (type != 1 && type != 5) continue;
            int durationFrames = parseInt(text(d.get("duration")), 0);
            if (durationFrames <= 0) continue;
            int startFrames = Math.max(0, parseInt(text(d.get("startTime")), 0));
            int offset = parseInt(text(d.get("startOffset")), 0);
            String asset = null;
            Element movieEl = d.get("movie");
            if (movieEl != null) {
                Map<String, Element> mv = plistDict(movieEl);
                String relative = text(mv.get("relativePath"));
                if (relative != null && !relative.isBlank()) {
                    String base = relative.substring(relative.lastIndexOf('/') + 1);
                    asset = findZipEntry(assets, base);
                    if (asset == null) {
                        try {
                            asset = findZipEntry(assets, URLDecoder.decode(base, StandardCharsets.UTF_8));
                        } catch (IllegalArgumentException ignored) {}
                    }
                }
                if (asset == null) {
                    String url = text(mv.get("URL"));
                    if (url != null) {
                        Matcher m = Pattern.compile("locId=([A-Za-z0-9-]+)").matcher(url);
                        if (m.find()) asset = findZipEntryContaining(assets, m.group(1));
                    }
                }
            }
            if (asset == null) continue;
            raw.add(new IMovieClip(
                asset, type == 5, startFrames / fps, durationFrames / fps, offset
            ));
        }
        raw.sort(Comparator.comparingInt(IMovieClip::offset));
        List<IMovieClip> result = new ArrayList<>();
        double total = 0;
        for (IMovieClip clip : raw) {
            if (result.size() >= 60 || total > 900) break;
            result.add(clip);
            total += clip.duration();
        }
        return result;
    }

    private static Element firstElementChild(Element parent, String tag) {
        NodeList children = parent.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (node.getNodeType() == Node.ELEMENT_NODE && tag.equals(((Element) node).getTagName())) {
                return (Element) node;
            }
        }
        return null;
    }

    private static Map<String, Element> plistDict(Element dictEl) {
        Map<String, Element> map = new LinkedHashMap<>();
        NodeList children = dictEl.getChildNodes();
        String pendingKey = null;
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (node.getNodeType() != Node.ELEMENT_NODE) continue;
            Element el = (Element) node;
            if ("key".equals(el.getTagName())) {
                pendingKey = el.getTextContent();
            } else if (pendingKey != null) {
                map.put(pendingKey, el);
                pendingKey = null;
            }
        }
        return map;
    }

    private static List<Element> plistArray(Element arrayEl) {
        List<Element> list = new ArrayList<>();
        NodeList children = arrayEl.getChildNodes();
        for (int i = 0; i < children.getLength(); i++) {
            Node node = children.item(i);
            if (node.getNodeType() == Node.ELEMENT_NODE) list.add((Element) node);
        }
        return list;
    }

    private static String text(Element el) {
        return el == null ? null : el.getTextContent();
    }

    private static int parseInt(String value, int fallback) {
        try {
            return Integer.parseInt(value == null ? "" : value.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    private static double parseDouble(String value, double fallback) {
        try {
            return Double.parseDouble(value == null ? "" : value.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    private static String findZipEntry(String[] names, String base) {
        for (String name : names) {
            if (name.equals(base) || name.endsWith("/" + base)) return name;
        }
        return null;
    }

    private static String findZipEntryContaining(String[] names, String locId) {
        for (String name : names) {
            String lower = name.toLowerCase(Locale.ROOT);
            if (!name.contains(locId)) continue;
            if (!(lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".png"))) continue;
            if (lower.contains("-export") || lower.contains("thumbnail")) continue;
            return name;
        }
        return null;
    }

    private static String largestAudioEntry(ZipFile zf) {
        ZipEntry best = null;
        long bestSize = -1;
        Enumeration<? extends ZipEntry> entries = zf.entries();
        while (entries.hasMoreElements()) {
            ZipEntry e = entries.nextElement();
            if (e.isDirectory()) continue;
            String lower = e.getName().toLowerCase(Locale.ROOT);
            if (!(lower.endsWith(".wav") || lower.endsWith(".mp3") || lower.endsWith(".m4a"))) continue;
            long size = e.getSize() < 0 ? 0 : e.getSize();
            if (best == null || size > bestSize) {
                best = e;
                bestSize = size;
            }
        }
        return best == null ? null : best.getName();
    }

    private static String extensionOf(String path) {
        int i = path.lastIndexOf('.');
        if (i < 0) return "bin";
        String ext = path.substring(i + 1).toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]", "");
        return ext.isEmpty() ? "bin" : ext;
    }

    private static String fmt(double seconds) {
        return String.format(Locale.ROOT, "%.3f", seconds);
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
