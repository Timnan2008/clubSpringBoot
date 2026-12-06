const exhibition = document.querySelector("#exhibition");

for (const form of exhibition.querySelectorAll("[data-action]")) {
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  form.append(status);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (form.dataset.confirm && !window.confirm(form.dataset.confirm)) return;

    const button = form.querySelector("button[type=submit]");
    const file = form.querySelector("input[type=file]")?.files[0];
    const url = new URL(form.action);
    if (form.hasAttribute("data-upload")) {
      if (!file) return;
      url.searchParams.set("club", form.elements.club.value);
    }

    button.disabled = true;
    status.textContent = file ? "正在上传…" : "正在提交…";
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.setRequestHeader("X-Workspace-Token", exhibition.dataset.token);
    request.responseType = "json";
    if (file) {
      request.setRequestHeader("Content-Type", "application/octet-stream");
      request.setRequestHeader("X-Exhibition-Filename", encodeURIComponent(file.name));
      request.upload.addEventListener("progress", ({ lengthComputable, loaded, total }) => {
        if (lengthComputable) {
          status.textContent = loaded === total
            ? "上传完成，正在保存作品，请保持页面开启。"
            : `正在上传 ${Math.round(loaded / total * 100)}%`;
        }
      });
    }
    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) {
        status.textContent = request.response?.message || "提交成功";
        window.location.reload();
        return;
      }
      button.disabled = false;
      status.textContent = request.status === 401
        ? "登录已过期，请重新登录后提交。"
        : request.response?.message || "提交失败，请稍后重试。";
    });
    request.addEventListener("error", () => {
      button.disabled = false;
      status.textContent = "连接中断，请刷新页面确认提交状态。";
    });
    request.send(file || new FormData(form));
  });
}
