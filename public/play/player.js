// Runs before each game's own keyboard handlers. Never reload to change display mode.
(() => {
  "use strict";
  const root = document.documentElement;
  const bar = document.getElementById("sm-bar");
  const info = document.getElementById("sm-info");
  const guide = document.getElementById("sm-guide");
  const toggle = document.getElementById("sm-screen");
  let focusMode = false;

  function explain(show) {
    guide.hidden = !show;
    info.setAttribute("aria-expanded", String(show));
    if (show) bar.scrollIntoView({ block: "start" });
  }
  function sync() {
    const active = !!document.fullscreenElement || focusMode;
    root.classList.toggle("sm-stage", active);
    toggle.setAttribute("aria-pressed", String(active));
    toggle.textContent = focusMode ? "退出专注" : active ? "退出全屏" : "全屏";
  }
  info.onclick = () => explain(guide.hidden);
  document.addEventListener("fullscreenchange", sync);
  toggle.onclick = async () => {
    explain(false);
    if (focusMode) focusMode = false;
    else if (document.fullscreenElement) await document.exitFullscreen();
    else {
      try {
        if (!document.fullscreenEnabled) throw Error("Use focus mode");
        await root.requestFullscreen();
      } catch { focusMode = true; }
    }
    sync();
    toggle.blur();
  };
  window.addEventListener("keydown", event => {
    if (event.key === "Escape" && !document.querySelector("dialog[open]")) {
      if (focusMode) { focusMode = false; sync(); }
      if (!guide.hidden) explain(false);
    }
    // Native links must not commit a shift, including during replay.
    if (event.target instanceof Element && event.target.closest("a[href]")) {
      event.stopPropagation();
      return;
    }
    if (bar.contains(event.target) || guide.contains(event.target)) event.stopPropagation();
  }, true);

  if (root.dataset.game !== "night-shift") return;

  // Keep the original confirmation step and replay validator for file transfers.
  document.addEventListener("nightshift:save-ready", ({target: code}) => {
      if (!(code instanceof HTMLTextAreaElement) || code.id !== "code" ||
          document.getElementById("sm-file-actions")) return;
      const current = code.value;
      const controls = document.createElement("div");
      controls.id = "sm-file-actions";
      const save = document.createElement("button");
      const load = document.createElement("button");
      const upload = document.createElement("input");
      const status = document.createElement("p");
      status.setAttribute("role", "status");
      status.id = "sm-file-status";
      save.id = "sm-save";
      load.id = "sm-load";
      save.textContent = "下载本局 JSON";
      load.textContent = "读取 JSON";
      upload.id = "sm-file";
      upload.type = "file";
      upload.hidden = true;
      upload.accept = "application/json,.json";
      save.onclick = () => {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([current], { type: "application/json" }));
        link.download = "night-shift.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 5000);
      };
      load.onclick = () => upload.click();
      upload.onchange = async () => {
        const file = upload.files[0];
        upload.value = "";
        if (!file) return;
        load.disabled = true;
        try {
          if (file.size > 32768) throw Error("Too large");
          const state = Hosting.load(await file.text());
          code.value = Hosting.save(state);
          status.textContent = "已核对 " + state.ledger.length + " 班，点「导入并继续」确认替换。";
        } catch {
          status.textContent = "文件无效或超过 32 KiB，未修改存档。";
        } finally { load.disabled = false; }
      };
      controls.append(save, load, upload);
      code.parentElement.after(controls, status);
  });
})();
