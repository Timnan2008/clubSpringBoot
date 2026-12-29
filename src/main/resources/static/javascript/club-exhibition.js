/* 优秀社长评选 · 页面交互
 *
 * 投稿（上传）流程：
 *   1. 选社团 + 选文件，页面始终显示文件名与进度百分比；
 *   2. 上传期间锁住控件，重复点击/回车都不会发第二个请求；
 *   3. 成功 → 明确显示「待审核」，随后刷新把记录写进「投稿记录」；
 *   4. 失败 → 显示后端返回的失败原因，保留已选文件，可直接重试；
 *      服务器端只有在成功后才会替换旧作品，失败不会动到原稿。
 */
const exhibition = document.querySelector("#exhibition");
const token = exhibition?.dataset.token || "";
const submissionForm = exhibition?.querySelector("form[data-upload]");

function statusNode(form) {
  let node = form.querySelector(":scope > .form-status");
  if (!node) {
    node = document.createElement("p");
    node.className = "form-status";
    node.setAttribute("role", "status");
    node.setAttribute("aria-live", "polite");
    form.append(node);
  }
  return node;
}

function describeError(response, fallback) {
  const message = response?.message || response?.error;
  if (message) return String(message);
  if (response?.status === 401) return "登录已过期，请重新登录后再提交。";
  return fallback;
}

function bindActions(root) {
  for (const form of root.querySelectorAll("form[data-action]:not([data-upload])")) {
    const status = statusNode(form);
    let sending = false;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (sending) return;
      if (form.dataset.confirm && !window.confirm(form.dataset.confirm)) return;
      const button = form.querySelector("button[type=submit]");
      sending = true;
      if (button) button.disabled = true;
      status.textContent = "正在提交…";
      try {
        const response = await fetch(form.action, {
          method: "POST",
          headers: { "X-Workspace-Token": root.dataset.token || "" },
          body: new FormData(form),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || String(data.ok) === "false") {
          throw new Error(describeError({ ...data, status: response.status }, "操作失败，请稍后重试。"));
        }
        status.textContent = data.message || "操作成功";
        window.location.reload();
      } catch (error) {
        status.textContent = error.message || "操作失败，请稍后重试。";
        if (button) button.disabled = false;
        sending = false;
      }
    });
  }
}

if (exhibition) bindActions(exhibition);

const home = document.querySelector("[data-exhibition-home]");
if (home) {
  fetch("/page/club-exhibition/home", { cache: "no-store" })
    .then((response) => {
      if (!response.ok) throw new Error("Unable to load exhibition");
      return response.text();
    })
    .then((markup) => {
      if (!markup.trim()) return;
      home.innerHTML = markup;
      bindActions(home.querySelector(".exhibition-gallery"));
      home.hidden = false;
    })
    .catch((error) => console.warn("Unable to load exhibition gallery", error));
}

/* ---------- 投稿上传 ---------- */
if (submissionForm) {
  const status = statusNode(submissionForm);
  const fields = submissionForm.querySelector(".upload-fields");
  const submit = submissionForm.querySelector("[data-upload-submit]");
  const retry = submissionForm.querySelector("[data-upload-retry]");
  const progress = submissionForm.querySelector("[data-upload-progress]");
  const bar = submissionForm.querySelector("[data-upload-bar]");
  const fill = submissionForm.querySelector("[data-upload-fill]");
  const nameOut = submissionForm.querySelector("[data-upload-name]");
  const percentOut = submissionForm.querySelector("[data-upload-percent]");
  const clubSelect = submissionForm.elements.club;
  const fileInput = submissionForm.elements.file;

  let sending = false;
  let activeRequest = null;

  const formatSize = (bytes) => {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  };

  const showFile = () => {
    const file = fileInput?.files?.[0];
    if (!file) {
      progress.hidden = true;
      nameOut.textContent = "尚未选择文件";
      percentOut.textContent = "0%";
      return;
    }
    progress.hidden = false;
    nameOut.textContent = `${file.name}${formatSize(file.size) ? " · " + formatSize(file.size) : ""}`;
  };

  const setProgress = (value) => {
    const percent = Math.max(0, Math.min(100, Math.round(value)));
    if (bar) bar.setAttribute("aria-valuenow", String(percent));
    if (fill) fill.style.width = percent + "%";
    percentOut.textContent = percent + "%";
  };

  const lock = (on) => {
    sending = on;
    if (fields) fields.disabled = on;
    if (submit) {
      submit.disabled = on;
      submit.textContent = on ? "正在提交…" : "提交作品";
    }
    if (retry) retry.hidden = true;
  };

  fileInput?.addEventListener("change", () => {
    showFile();
    if (fileInput.files?.[0]) {
      setProgress(0);
      status.textContent = "";
    }
  });

  window.addEventListener("beforeunload", (event) => {
    if (!sending) return;
    event.preventDefault();
    event.returnValue = "作品还在上传，离开会中断。";
  });

  const upload = () => {
    if (sending) return;
    const file = fileInput?.files?.[0];
    if (!clubSelect?.value) {
      status.textContent = "请先选择社团。";
      clubSelect?.focus();
      return;
    }
    if (!file) {
      status.textContent = "请先选择要提交的作品文件。";
      fileInput?.focus();
      return;
    }

    const url = new URL(submissionForm.action, location.origin);
    url.searchParams.set("club", clubSelect.value);

    lock(true);
    progress.hidden = false;
    showFile();
    setProgress(0);
    status.textContent = `正在上传 ${file.name}…`;

    const request = new XMLHttpRequest();
    activeRequest = request;
    request.open("POST", url);
    request.responseType = "json";
    request.setRequestHeader("X-Workspace-Token", token);
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.setRequestHeader("X-Exhibition-Filename", encodeURIComponent(file.name));

    request.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable) return;
      const percent = (event.loaded / event.total) * 100;
      setProgress(percent);
      status.textContent =
        event.loaded >= event.total
          ? `上传完成，正在保存 ${file.name}，请保持页面开启。`
          : `正在上传 ${file.name} · ${Math.round(percent)}%`;
    });

    request.addEventListener("load", () => {
      activeRequest = null;
      const body = request.response || {};
      const ok = request.status >= 200 && request.status < 300 && String(body.ok) !== "false";
      if (ok) {
        setProgress(100);
        status.textContent = body.message || "作品已提交，等待审核。";
        status.dataset.state = "pending";
        // 成功后才刷新：让「投稿记录」里立刻出现这条待审核记录。
        window.setTimeout(() => window.location.reload(), 900);
        return;
      }
      lock(false);
      status.dataset.state = "failed";
      status.textContent =
        describeError(body, "提交失败，请重试。") + "（之前提交的原稿没有被替换）";
      if (retry) retry.hidden = false;
    });

    const failure = (message) => {
      activeRequest = null;
      lock(false);
      status.dataset.state = "failed";
      status.textContent = message;
      if (retry) retry.hidden = false;
    };

    request.addEventListener("error", () =>
      failure("网络中断，上传没有完成。已选文件还在，可以直接重试。"),
    );
    request.addEventListener("abort", () =>
      failure("上传已取消。已选文件还在，可以直接重试。"),
    );
    request.addEventListener("timeout", () =>
      failure("上传超时。已选文件还在，可以直接重试。"),
    );

    request.send(file);
  };

  submissionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    upload();
  });

  retry?.addEventListener("click", () => upload());

  // 离开页面前取消进行中的上传，避免留下半截请求。
  window.addEventListener("pagehide", () => activeRequest?.abort());

  showFile();
}

/* ---------- PDF / PPT 逐页预览 ---------- */
(() => {
  const viewer = document.getElementById("work-pages");
  if (!viewer) return;
  const image = viewer.querySelector("#work-page-image");
  const prev = viewer.querySelector("#work-page-prev");
  const next = viewer.querySelector("#work-page-next");
  const counter = viewer.querySelector("#work-page-counter");
  if (!image || !prev || !next || !counter) return;
  const total = Math.max(1, Number(viewer.dataset.total) || 1);
  let page = 1;
  const base = image.src.slice(0, image.src.lastIndexOf("/") + 1);
  const show = (target) => {
    const nextPage = Math.max(1, Math.min(total, target));
    page = nextPage;
    image.src = base + page;
    image.alt = `作品预览 · 第 ${page} 页`;
    counter.textContent = `${page} / ${total}`;
    prev.disabled = page <= 1;
    next.disabled = page >= total;
  };
  prev.addEventListener("click", () => show(page - 1));
  next.addEventListener("click", () => show(page + 1));
  image.addEventListener("click", () => show(page >= total ? 1 : page + 1));
  document.addEventListener("keydown", (event) => {
    if (event.key === "ArrowLeft") show(page - 1);
    else if (event.key === "ArrowRight") show(page + 1);
  });
  show(1);
})();
