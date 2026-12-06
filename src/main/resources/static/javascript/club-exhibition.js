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
    if (file && file.size > 190 * 1024 * 1024) {
      status.textContent = "文件超过 190 MB，请压缩后重试。";
      return;
    }

    button.disabled = true;
    status.textContent = file ? "正在上传…" : "正在提交…";
    const request = new XMLHttpRequest();
    request.open("POST", form.action);
    request.setRequestHeader("X-Workspace-Token", exhibition.dataset.token);
    request.responseType = "json";
    if (file) {
      request.upload.addEventListener("progress", ({ lengthComputable, loaded, total }) => {
        if (lengthComputable) {
          status.textContent = loaded === total
            ? "上传完成，正在处理视频，请保持页面开启。"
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
    request.send(new FormData(form));
  });
}
