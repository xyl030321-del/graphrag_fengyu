(function () {
  const overlay = document.getElementById("loadingOverlay");
  const subtitle = document.getElementById("loadingSubtitle");
  const hint = document.getElementById("loadingHint");

  function showLoading(type) {
    if (!overlay) return;

    let sub = "請稍候…";
    let h = "建議保持此頁面開啟，完成後會自動顯示結果。";

    if (type === "ask") {
      sub = "正在查詢知識圖譜並生成回答…";
      h = "這可能需要幾秒到數十秒（視文件量與查詢模式而定）。";
    } else if (type === "upload") {
      sub = "正在上傳並處理文件（PDF 轉句子）…";
      h = "檔案越大處理越久。請不要關閉頁面。";
    } else if (type === "build") {
      sub = "正在建立 / 更新知識圖譜（Index）…";
      h = "Index 期間請勿重新整理或關閉視窗。";
    }

    subtitle.textContent = sub;
    hint.textContent = h;

    overlay.classList.add("show");
    overlay.setAttribute("aria-hidden", "false");
  }

  function hideLoading() {
    if (!overlay) return;
    overlay.classList.remove("show");
    overlay.setAttribute("aria-hidden", "true");
  }

  function disableSubmitButtons(form) {
    const btns = form.querySelectorAll('button[type="submit"], input[type="submit"]');
    btns.forEach((b) => {
      b.disabled = true;
      b.classList.add("is-disabled");
    });
  }

  function enableSubmitButtons(form) {
    const btns = form.querySelectorAll('button[type="submit"], input[type="submit"]');
    btns.forEach((b) => {
      b.disabled = false;
      b.classList.remove("is-disabled");
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  async function copyToClipboard(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.top = "-9999px";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  // --------- Collapsible helpers (FIXED) ----------
  function setCollapsed(cardEl, collapsed) {
    const body = cardEl.querySelector(".chat-body");
    const btn = cardEl.querySelector(".toggle-btn");
    if (!body || !btn) return;

    // Toggle class
    body.classList.toggle("collapsed", collapsed);

    // Update button label + accessibility
    btn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    btn.innerHTML = collapsed ? "展開" : "收合";
  }

  function applyDefaultCollapse(chatBox) {
    if (!chatBox) return;
    const items = Array.from(chatBox.querySelectorAll(".chat-item"));
    // latest open, others collapsed
    items.forEach((el, idx) => setCollapsed(el, idx !== 0));
  }

  // ===== Step 7 formatting =====
  function formatAnswerToHtml(raw) {
    const text = (raw || "").replace(/\r\n/g, "\n").trim();
    if (!text) return `<div class="ans-empty">（沒有輸出）</div>`;

    const lines = text.split("\n");
    const html = [];

    let inUl = false;
    let inOl = false;

    function closeLists() {
      if (inUl) { html.push("</ul>"); inUl = false; }
      if (inOl) { html.push("</ol>"); inOl = false; }
    }

    const bulletRe = /^\s*(?:[-*•]|‧|・)\s+(.*)$/;
    const numRe = /^\s*(\d+)[\.\)]\s+(.*)$/;
    const cnNumRe = /^\s*([一二三四五六七八九十]+)[、\.]\s*(.*)$/;
    const titleRe = /^\s*(?:#{1,3}\s*)?([^\n]{2,28})\s*[:：]\s*$/;
    const dividerRe = /^\s*(?:=|-){6,}\s*$/;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trimEnd();
      const t = line.trim();

      if (!t) { closeLists(); continue; }

      if (dividerRe.test(t)) {
        closeLists();
        html.push(`<div class="ans-divider"></div>`);
        continue;
      }

      if (titleRe.test(t) && t.length <= 32) {
        closeLists();
        const m = t.match(titleRe);
        const title = m ? m[1] : t;
        html.push(`<div class="ans-h">${escapeHtml(title)}</div>`);
        continue;
      }

      const bm = t.match(bulletRe);
      if (bm) {
        if (inOl) { html.push("</ol>"); inOl = false; }
        if (!inUl) { html.push(`<ul class="ans-ul">`); inUl = true; }
        html.push(`<li>${escapeHtml(bm[1])}</li>`);
        continue;
      }

      const nm = t.match(numRe);
      if (nm) {
        if (inUl) { html.push("</ul>"); inUl = false; }
        if (!inOl) { html.push(`<ol class="ans-ol">`); inOl = true; }
        html.push(`<li>${escapeHtml(nm[2])}</li>`);
        continue;
      }

      const cm = t.match(cnNumRe);
      if (cm) {
        if (inUl) { html.push("</ul>"); inUl = false; }
        if (!inOl) { html.push(`<ol class="ans-ol">`); inOl = true; }
        html.push(`<li>${escapeHtml(cm[2] || "")}</li>`);
        continue;
      }

      closeLists();
      const isKey = /^(結論|重點|摘要|建議|風險|注意|因此|綜合|依據)/.test(t);
      html.push(`<p class="ans-p${isKey ? " is-key" : ""}">${escapeHtml(t)}</p>`);
    }

    closeLists();
    return html.join("\n");
  }

  // ===== Step 8: typewriter (latest answer only) =====
  function startTypewriter(latestCardEl, rawText, onDone) {
    const twBox = latestCardEl.querySelector(".typewriter-pre");
    const skipBtn = latestCardEl.querySelector(".skip-btn");
    if (!twBox) { onDone?.(); return; }

    const full = (rawText || "").replace(/\r\n/g, "\n");
    let i = 0;
    let stopped = false;

    function writeChunk() {
      if (stopped) return;

      const remaining = full.length - i;
      const chunkSize = remaining > 2000 ? 6 : remaining > 800 ? 4 : 2;
      i = Math.min(full.length, i + chunkSize);

      twBox.textContent = full.slice(0, i);

      if (i < full.length) {
        requestAnimationFrame(writeChunk);
      } else {
        onDone?.();
      }
    }

    function skip() {
      if (stopped) return;
      stopped = true;
      twBox.textContent = full;
      onDone?.();
    }

    if (skipBtn) skipBtn.addEventListener("click", skip, { once: true });

    requestAnimationFrame(writeChunk);
  }

  function buildChatItem(item, index, isLatest) {
    const modeLabel = item.mode === "global" ? "Global" : "Local";
    const elapsed = (typeof item.elapsed === "number") ? item.elapsed.toFixed(2) : item.elapsed;
    const rawAnswer = item.answer ?? "";

    const wrapper = document.createElement("div");
    wrapper.className = "chat-item" + (isLatest ? " is-latest" : "");

    const formattedHtml = formatAnswerToHtml(rawAnswer);

    wrapper.innerHTML = `
      <div class="chat-topbar">
        <div class="chat-meta">
          <span class="chat-mode ${item.mode === "global" ? "mode-global" : "mode-local"}">${escapeHtml(modeLabel)}</span>
          <span class="chat-time">約 ${escapeHtml(elapsed)} 秒</span>
        </div>

        <div class="chat-actions">
          <button class="btn-ghost toggle-btn" type="button" aria-expanded="${isLatest ? "true" : "false"}">${isLatest ? "收合" : "展開"}</button>
          ${isLatest ? `<button class="btn-ghost skip-btn" type="button">跳過</button>` : ``}
          <button class="btn-ghost copy-btn" type="button" data-copy="${escapeHtml(rawAnswer)}">複製</button>
        </div>
      </div>

      <div class="chat-body ${isLatest ? "" : "collapsed"}">
        <div class="chat-question">Q${index}：${escapeHtml(item.question)}</div>

        ${
          isLatest
            ? `
              <div class="chat-answer-rich is-typing">
                <pre class="typewriter-pre"></pre>
              </div>
              <div class="chat-answer-rich is-final" style="display:none;">
                ${formattedHtml}
              </div>
            `
            : `
              <div class="chat-answer-rich">
                ${formattedHtml}
              </div>
            `
        }
      </div>
    `;

    wrapper._typewriterRaw = rawAnswer;
    wrapper._isLatest = isLatest;
    return wrapper;
  }

  function scrollChatToTop(chatBox) {
    if (!chatBox) return;
    chatBox.scrollTop = 0;
  }

  // Delegated clicks for copy + toggle (KEEP)
  document.addEventListener("click", async (e) => {
    const copyBtn = e.target.closest(".copy-btn");
    if (copyBtn) {
      const raw = copyBtn.getAttribute("data-copy") || "";
      const ok = await copyToClipboard(raw);

      const old = copyBtn.textContent;
      copyBtn.textContent = ok ? "已複製" : "複製失敗";
      copyBtn.classList.add(ok ? "copy-ok" : "copy-fail");
      setTimeout(() => {
        copyBtn.textContent = old;
        copyBtn.classList.remove("copy-ok", "copy-fail");
      }, 1200);
      return;
    }

    const toggleBtn = e.target.closest(".toggle-btn");
    if (toggleBtn) {
      const card = toggleBtn.closest(".chat-item");
      if (!card) return;
      const body = card.querySelector(".chat-body");
      const collapsed = body?.classList.contains("collapsed");
      setCollapsed(card, !collapsed);
      return;
    }
  });

  async function handleAjaxAsk(form) {
    const apiUrl = form.getAttribute("data-api");
    if (!apiUrl) return false;

    const fd = new FormData(form);
    const question = (fd.get("question") || "").toString().trim();
    if (!question) return true;

    disableSubmitButtons(form);
    showLoading("ask");

    try {
      const res = await fetch(apiUrl, { method: "POST", body: fd });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        alert(data.error || "Request failed.");
        return true;
      }

      const chatBox = document.getElementById("chatHistory");
      const placeholder = document.getElementById("chatPlaceholder");
      if (placeholder) placeholder.remove();

      if (chatBox) {
        chatBox.innerHTML = "";
        const history = data.history || [];
        const reversed = [...history].reverse(); // latest first

        const nodes = reversed.map((it, idx) => buildChatItem(it, idx + 1, idx === 0));
        nodes.forEach((n) => chatBox.appendChild(n));

        applyDefaultCollapse(chatBox);
        scrollChatToTop(chatBox);

        // Start typewriter for latest only
        const latest = nodes[0];
        if (latest && latest._isLatest) {
          const raw = latest._typewriterRaw || "";
          const typingBox = latest.querySelector(".chat-answer-rich.is-typing");
          const finalBox = latest.querySelector(".chat-answer-rich.is-final");

          startTypewriter(latest, raw, () => {
            if (typingBox) typingBox.style.display = "none";
            if (finalBox) finalBox.style.display = "";
            const skipBtn = latest.querySelector(".skip-btn");
            if (skipBtn) skipBtn.remove();
          });
        }
      }

      const ta = form.querySelector('textarea[name="question"]');
      if (ta) ta.value = "";

    } catch (e) {
      console.error(e);
      alert("Network / server error. Please try again.");
    } finally {
      hideLoading();
      enableSubmitButtons(form);
    }

    return true;
  }

  // Hook forms
  document.querySelectorAll("form[data-loading]").forEach((form) => {
    const isAjaxAsk = form.getAttribute("data-ajax") === "ask";

    form.addEventListener("submit", async (evt) => {
      if (isAjaxAsk) {
        evt.preventDefault();
        await handleAjaxAsk(form);
        return;
      }
      const type = form.getAttribute("data-loading") || "generic";
      disableSubmitButtons(form);
      showLoading(type);
    });

    // Enter to send (Shift+Enter newline)
    if (isAjaxAsk) {
      const ta = form.querySelector('textarea[name="question"]');
      if (ta) {
        ta.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter" && !ev.shiftKey) {
            ev.preventDefault();
            form.requestSubmit();
          }
        });
      }
    }
  });

  window.addEventListener("pageshow", () => {
    hideLoading();
  });
})();
