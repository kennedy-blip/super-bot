/* SuperBot client logic.
 *
 * Port of the previous React hooks/components to dependency-free ES2020.
 * Behavior kept intentionally identical:
 *   - settings + messages persisted in localStorage under the same keys
 *   - incognito mode stops message persistence and enables double-tap hiding
 *   - Gemini model fallback: flash -> pro, quota errors abort the fallback
 *   - attachments (images/video/screen/file/folder) as base64 data URLs
 */
(function () {
  "use strict";

  var CONFIG = window.SUPERBOT_CONFIG || {};
  var KEYS = CONFIG.storageKeys || {
    settings: "ai-chat-settings",
    messages: "ai-chat-messages",
    model: "gemini_model",
  };
  var MODELS = CONFIG.models || ["gemini-1.5-flash-latest", "gemini-1.5-pro-latest"];
  var GEMINI = CONFIG.gemini || {};
  var DATA = CONFIG.ui || { chat: {}, settings: {}, incognito: {}, errors: {}, welcome: {} };

  var state = {
    apiKey: "",
    incognitoMode: false,
    messages: [],
    attachments: [],
    isLoading: false,
    error: null,
    currentModel: MODELS[0],
    isHidden: false,
    isListening: false,
    lastTap: 0,
    recognition: null,
  };

  var el = {};

  /* ------------------------------------------------------------------ */
  /* storage                                                             */
  /* ------------------------------------------------------------------ */
  function readSettings() {
    var settings = { apiKey: CONFIG.geminiApiKey || "", incognitoMode: false };
    try {
      var raw = localStorage.getItem(KEYS.settings);
      if (raw) {
        var stored = JSON.parse(raw);
        settings.incognitoMode = Boolean(stored.incognitoMode);
        if (!settings.apiKey && typeof stored.apiKey === "string") {
          settings.apiKey = stored.apiKey;
        }
      }
    } catch (e) {
      console.error("Failed to load settings:", e);
    }
    return settings;
  }

  function saveSettings() {
    try {
      localStorage.setItem(
        KEYS.settings,
        JSON.stringify({ apiKey: state.apiKey, incognitoMode: state.incognitoMode })
      );
    } catch (e) {
      console.error("Failed to save settings:", e);
    }
  }

  function readMessages() {
    try {
      var raw = localStorage.getItem(KEYS.messages);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      console.error("Failed to load messages:", e);
      return [];
    }
  }

  function saveMessages() {
    if (state.incognitoMode) return;
    try {
      localStorage.setItem(KEYS.messages, JSON.stringify(state.messages));
    } catch (e) {
      console.error("Failed to save messages:", e);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Gemini client (same request shape as the React hook)                */
  /* ------------------------------------------------------------------ */
  function apiUrl(model) {
    var base = GEMINI.endpoint || "https://generativelanguage.googleapis.com/v1/models";
    return base + "/" + model + ":" + (GEMINI.action || "generateContent");
  }

  function formatMessages(messages) {
    return messages.map(function (msg) {
      var parts = [{ text: msg.content }];
      (msg.attachments || []).forEach(function (att) {
        if (att.base64 && (att.type === "image" || att.type === "screen" || att.type === "video")) {
          parts.unshift({
            inline_data: {
              mime_type: att.mimeType,
              data: att.base64.split(",")[1] || att.base64,
            },
          });
        }
      });
      return { role: msg.role === "assistant" ? "model" : "user", parts: parts };
    });
  }

  function requestModel(model, formatted, apiKey) {
    return fetch(apiUrl(model) + "?key=" + encodeURIComponent(apiKey), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: formatted,
        generationConfig: GEMINI.generationConfig || {},
        safetySettings: GEMINI.safetySettings || [],
      }),
    })
      .then(function (response) {
        if (!response.ok) {
          return response.json().then(
            function (data) {
              return {
                success: false,
                error: (data && data.error && data.error.message) || DATA.errors.requestFailed,
              };
            },
            function () {
              return { success: false, error: "HTTP " + response.status };
            }
          );
        }
        return response.json().then(function (data) {
          return { success: true, data: data };
        });
      })
      .catch(function (err) {
        return { success: false, error: err && err.message ? err.message : DATA.errors.network };
      });
  }

  function sendMessage(content, attachments) {
    if (!state.apiKey) {
      return Promise.reject(new Error(DATA.errors.noApiKey));
    }

    var userMessage = {
      id: String(Date.now()),
      role: "user",
      content: content,
      timestamp: new Date().toISOString(),
      attachments: attachments && attachments.length ? attachments : undefined,
    };

    state.messages.push(userMessage);
    state.isLoading = true;
    state.error = null;
    renderMessages();
    updateComposer();

    var history = state.messages.slice(0, -1).concat([userMessage]);
    var formatted = formatMessages(history);
    var modelsToTry = [state.currentModel].concat(
      MODELS.filter(function (model) {
        return model !== state.currentModel;
      })
    );

    function attempt(index, lastError) {
      if (index >= modelsToTry.length) {
        return Promise.reject(new Error(lastError || DATA.errors.unknown));
      }
      var model = modelsToTry[index];
      return requestModel(model, formatted, state.apiKey).then(function (result) {
        if (result.success && result.data) {
          if (model !== state.currentModel) {
            state.currentModel = model;
            try {
              localStorage.setItem(KEYS.model, model);
            } catch (e) {
              /* ignore quota errors from storage */
            }
          }
          var candidates = (result.data.candidates || [])[0];
          var parts = (candidates && candidates.content && candidates.content.parts) || [];
          return (parts[0] && parts[0].text) || DATA.chat.noResponse;
        }
        var message = result.error || DATA.errors.unknown;
        if (String(message).toLowerCase().indexOf("quota") !== -1) {
          throw new Error(message);
        }
        return attempt(index + 1, message);
      });
    }

    return attempt(0, "").then(
      function (reply) {
        state.messages.push({
          id: String(Date.now() + 1),
          role: "assistant",
          content: reply,
          timestamp: new Date().toISOString(),
        });
        state.isLoading = false;
        renderMessages();
        updateComposer();
        saveMessages();
      },
      function (err) {
        var message = err && err.message ? err.message : DATA.errors.generic;
        state.error = message;
        state.messages.push({
          id: String(Date.now() + 1),
          role: "assistant",
          content: "Error: " + message,
          timestamp: new Date().toISOString(),
        });
        state.isLoading = false;
        renderMessages();
        updateComposer();
        saveMessages();
      }
    );
  }

  /* ------------------------------------------------------------------ */
  /* attachments                                                         */
  /* ------------------------------------------------------------------ */
  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () {
        var base64 = reader.result;
        var type = "file";
        if (file.type.indexOf("image/") === 0) type = "image";
        else if (file.type.indexOf("video/") === 0) type = "video";
        resolve({
          id: String(Date.now()) + Math.random().toString(36).slice(2, 11),
          type: type,
          name: file.name,
          url: base64,
          mimeType: file.type,
          base64: base64,
        });
      };
      reader.onerror = function () {
        reject(new Error(DATA.errors.readFile));
      };
      reader.readAsDataURL(file);
    });
  }

  function handleFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    return Promise.all(
      files.map(function (file) {
        return readFile(file).catch(function (err) {
          console.error("Failed to process file:", file.name, err);
          return null;
        });
      })
    ).then(function (results) {
      state.attachments = state.attachments.concat(
        results.filter(function (item) {
          return item;
        })
      );
      renderAttachmentPreview();
    });
  }

  /* ------------------------------------------------------------------ */
  /* screen capture                                                      */
  /* ------------------------------------------------------------------ */
  function captureScreen() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) {
      state.error = "Screen capture is not supported in this browser";
      renderMessages();
      return Promise.resolve();
    }
    el.captureScreen.classList.add("is-sharing");
    return navigator.mediaDevices
      .getDisplayMedia({ video: { displaySurface: "monitor" } })
      .then(function (stream) {
        var video = document.createElement("video");
        video.srcObject = stream;
        return video.play().then(function () {
          return new Promise(function (resolve) {
            setTimeout(resolve, 100);
          }).then(function () {
            var canvas = document.createElement("canvas");
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            var ctx = canvas.getContext("2d");
            if (ctx) ctx.drawImage(video, 0, 0);
            stream.getTracks().forEach(function (track) {
              track.stop();
            });
            var dataUrl = canvas.toDataURL("image/png");
            state.attachments.push({
              id: String(Date.now()),
              type: "screen",
              name: "Screenshot " + new Date().toLocaleTimeString(),
              url: dataUrl,
              mimeType: "image/png",
              base64: dataUrl,
            });
            renderAttachmentPreview();
          });
        });
      })
      .catch(function (err) {
        console.error("Screen capture failed:", err);
      })
      .then(function () {
        el.captureScreen.classList.remove("is-sharing");
      });
  }

  /* ------------------------------------------------------------------ */
  /* speech recognition                                                  */
  /* ------------------------------------------------------------------ */
  function setupSpeech() {
    var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) return false;

    var recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";
    recognition.onresult = function (event) {
      var text = "";
      for (var i = event.resultIndex; i < event.results.length; i += 1) {
        text += event.results[i][0].transcript;
      }
      el.messageInput.value += text;
      autoResize();
      updateComposer();
    };
    recognition.onerror = function (event) {
      console.error("Speech recognition error:", event.error);
      setListening(false);
    };
    recognition.onend = function () {
      setListening(false);
    };
    state.recognition = recognition;
    return true;
  }

  function setListening(listening) {
    state.isListening = listening;
    el.listeningIndicator.hidden = !listening;
    el.toggleVoice.classList.toggle("is-active", listening);
    el.toggleVoice.title = listening ? DATA.chat.stopVoice : DATA.chat.startVoice;
  }

  function toggleVoice() {
    if (!state.recognition) return;
    if (state.isListening) {
      state.recognition.stop();
      setListening(false);
      return;
    }
    try {
      state.recognition.start();
      setListening(true);
    } catch (err) {
      console.error("Failed to start speech recognition:", err);
    }
  }

  /* ------------------------------------------------------------------ */
  /* incognito                                                           */
  /* ------------------------------------------------------------------ */
  function applyIncognito() {
    el.incognitoToggle.setAttribute("aria-checked", state.incognitoMode ? "true" : "false");
    el.badge.hidden = !state.incognitoMode;
    if (!state.incognitoMode) {
      state.isHidden = false;
      renderIncognito();
    }
  }

  function setHidden(hidden) {
    state.isHidden = hidden;
    renderIncognito();
  }

  function renderIncognito() {
    var active = state.incognitoMode && state.isHidden;
    el.overlay.hidden = !active;
    el.badge.hidden = !state.incognitoMode;
    if (state.incognitoMode) {
      el.badge.textContent = state.isHidden ? DATA.incognito.badgeHidden : DATA.incognito.badgeOn;
      el.badge.classList.toggle("badge--hidden", state.isHidden);
    }
  }

  function onTouchEnd() {
    if (!state.incognitoMode) return;
    var now = Date.now();
    if (now - state.lastTap < 300) {
      setHidden(!state.isHidden);
    }
    state.lastTap = now;
  }

  /* ------------------------------------------------------------------ */
  /* rendering                                                           */
  /* ------------------------------------------------------------------ */
  function svgIcon(id, className) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", className || "icon");
    var use = document.createElementNS("http://www.w3.org/2000/svg", "use");
    use.setAttribute("href", "#i-" + id);
    svg.appendChild(use);
    return svg;
  }

  function formatTime(value) {
    var date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return "";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }

  function buildAttachments(attachments) {
    var wrap = document.createElement("div");
    wrap.className = "message__attachments";
    attachments.forEach(function (att) {
      var item = document.createElement("div");
      item.className = "message__attachment";
      if (att.type === "image" || att.type === "screen") {
        var img = document.createElement("img");
        img.src = att.url;
        img.alt = att.name;
        item.appendChild(img);
      } else if (att.type === "video") {
        var video = document.createElement("video");
        video.src = att.url;
        video.controls = true;
        item.appendChild(video);
      } else {
        var file = document.createElement("div");
        file.className = "message__file";
        file.appendChild(svgIcon("file"));
        var name = document.createElement("span");
        name.textContent = att.name;
        file.appendChild(name);
        item.appendChild(file);
      }
      wrap.appendChild(item);
    });
    return wrap;
  }

  function buildMessage(message) {
    var isUser = message.role === "user";
    var row = document.createElement("div");
    row.className = "message " + (isUser ? "message--user" : "message--assistant");
    row.dataset.role = message.role;

    var avatar = document.createElement("div");
    avatar.className = "message__avatar";
    avatar.textContent = isUser ? "U" : "AI";

    var body = document.createElement("div");
    body.className = "message__body";

    if (message.attachments && message.attachments.length) {
      body.appendChild(buildAttachments(message.attachments));
    }

    var bubble = document.createElement("div");
    bubble.className = "message__bubble";
    var text = document.createElement("p");
    text.className = "message__text";
    text.textContent = message.content;
    bubble.appendChild(text);
    body.appendChild(bubble);

    var time = document.createElement("span");
    time.className = "message__time";
    time.textContent = formatTime(message.timestamp);
    body.appendChild(time);

    row.appendChild(avatar);
    row.appendChild(body);
    return row;
  }

  function renderMessages() {
    var hasMessages = state.messages.length > 0;
    el.welcome.hidden = hasMessages;
    el.messageList.hidden = !hasMessages;
    el.messageList.textContent = "";

    if (hasMessages) {
      state.messages.forEach(function (message) {
        el.messageList.appendChild(buildMessage(message));
      });
    }

    if (state.isLoading) {
      var row = document.createElement("div");
      row.className = "message message--assistant";
      var avatar = document.createElement("div");
      avatar.className = "message__avatar";
      avatar.textContent = "AI";
      var body = document.createElement("div");
      body.className = "message__body";
      var typing = document.createElement("div");
      typing.className = "typing";
      typing.setAttribute("role", "status");
      typing.setAttribute("aria-label", DATA.chat.thinking);
      for (var i = 0; i < 3; i += 1) typing.appendChild(document.createElement("span"));
      body.appendChild(typing);
      row.appendChild(avatar);
      row.appendChild(body);
      row.id = "typing-indicator";
      el.messageList.appendChild(row);
    }

    if (state.error) {
      var banner = document.createElement("div");
      banner.className = "error-banner";
      banner.setAttribute("role", "alert");
      banner.textContent = state.error;
      el.messageList.appendChild(banner);
    }

    if (hasMessages || state.isLoading || state.error) {
      el.messageList.scrollTop = el.messageList.scrollHeight;
    }
  }

  function renderWelcomeCta() {
    el.welcomeCta.hidden = Boolean(state.apiKey);
  }

  function renderAttachmentPreview() {
    el.attachmentPreview.textContent = "";
    el.attachmentPreview.hidden = state.attachments.length === 0;

    state.attachments.forEach(function (att) {
      var item = document.createElement("div");
      item.className = "attachment-preview__item";

      if (att.type === "image" || att.type === "screen") {
        var img = document.createElement("img");
        img.src = att.url;
        img.alt = att.name;
        item.appendChild(img);
      } else {
        var thumb = document.createElement("div");
        thumb.className = "attachment-preview__thumb";
        thumb.appendChild(svgIcon(att.type === "video" ? "play" : "file", "icon"));
        item.appendChild(thumb);
      }

      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "attachment-preview__remove";
      remove.setAttribute("aria-label", "Remove " + att.name);
      remove.appendChild(svgIcon("x", "icon"));
      remove.addEventListener("click", function () {
        state.attachments = state.attachments.filter(function (item2) {
          return item2.id !== att.id;
        });
        renderAttachmentPreview();
      });
      item.appendChild(remove);

      var name = document.createElement("span");
      name.className = "attachment-preview__name";
      name.textContent = att.name.length > 8 ? att.name.slice(0, 8) + "..." : att.name;
      item.appendChild(name);

      el.attachmentPreview.appendChild(item);
    });
  }

  function autoResize() {
    el.messageInput.style.height = "auto";
    el.messageInput.style.height = Math.min(el.messageInput.scrollHeight, 150) + "px";
  }

  function canSend() {
    var hasContent = el.messageInput.value.trim().length > 0 || state.attachments.length > 0;
    return hasContent && !state.isLoading && Boolean(state.apiKey);
  }

  function updateComposer() {
    var disabled = !state.apiKey;
    el.messageInput.disabled = disabled;
    el.messageInput.placeholder = disabled ? DATA.chat.placeholderDisabled : DATA.chat.placeholder;
    el.sendButton.disabled = !canSend();
    el.sendButton.classList.toggle("is-enabled", canSend());
    el.sendIcon.hidden = state.isLoading;
    el.sendSpinner.hidden = !state.isLoading;
    el.attachFile.disabled = state.isLoading;
    el.attachFolder.disabled = state.isLoading;
    el.captureScreen.disabled = state.isLoading;
    renderWelcomeCta();
  }

  function handleSend() {
    if (!canSend()) return;
    var text = el.messageInput.value.trim() || DATA.chat.attachmentFallback;
    var attachments = state.attachments.slice();
    el.messageInput.value = "";
    el.messageInput.style.height = "auto";
    state.attachments = [];
    renderAttachmentPreview();
    sendMessage(text, attachments);
  }

  function clearChat() {
    state.messages = [];
    state.error = null;
    try {
      localStorage.removeItem(KEYS.messages);
    } catch (e) {
      console.error("Failed to clear messages:", e);
    }
    renderMessages();
    updateComposer();
  }

  /* ------------------------------------------------------------------ */
  /* settings modal                                                      */
  /* ------------------------------------------------------------------ */
  function openSettings() {
    el.apiKeyInput.value = state.apiKey;
    el.apiKeyInput.type = "password";
    el.apiKeyEye.hidden = false;
    el.apiKeyEyeOff.hidden = true;
    el.incognitoToggle.setAttribute("aria-checked", state.incognitoMode ? "true" : "false");
    el.settingsModal.hidden = false;
    el.apiKeyInput.focus();
  }

  function closeSettings() {
    el.settingsModal.hidden = true;
  }

  function saveSettingsFromModal() {
    state.apiKey = el.apiKeyInput.value.trim();
    state.incognitoMode = el.incognitoToggle.getAttribute("aria-checked") === "true";
    saveSettings();
    applyIncognito();
    closeSettings();
    updateComposer();
    renderWelcomeCta();
  }

  /* ------------------------------------------------------------------ */
  /* wiring                                                              */
  /* ------------------------------------------------------------------ */
  var ELEMENT_IDS = {
    overlay: "incognito-overlay",
    badge: "incognito-badge",
    clearChat: "clear-chat",
    openSettings: "open-settings",
    welcome: "welcome-screen",
    welcomeCta: "welcome-cta",
    messageList: "message-list",
    attachmentPreview: "attachment-preview",
    fileInput: "file-input",
    attachFile: "attach-file",
    folderInput: "folder-input",
    attachFolder: "attach-folder",
    captureScreen: "capture-screen",
    toggleVoice: "toggle-voice",
    messageInput: "message-input",
    sendButton: "send-message",
    sendIcon: "send-icon",
    sendSpinner: "send-spinner",
    listeningIndicator: "listening-indicator",
    settingsModal: "settings-modal",
    apiKeyInput: "api-key-input",
    toggleApiKey: "toggle-api-key",
    apiKeyEye: "api-key-eye",
    apiKeyEyeOff: "api-key-eye-off",
    incognitoToggle: "incognito-toggle",
    cancelSettings: "cancel-settings",
    closeSettings: "close-settings",
    saveSettings: "save-settings",
  };

  function cacheElements() {
    var missing = [];
    Object.keys(ELEMENT_IDS).forEach(function (key) {
      el[key] = document.getElementById(ELEMENT_IDS[key]);
      if (!el[key]) missing.push(ELEMENT_IDS[key]);
    });
    if (missing.length) {
      throw new Error("Missing required elements: " + missing.join(", "));
    }
  }

  function boot() {
    cacheElements();

    var settings = readSettings();
    state.apiKey = settings.apiKey;
    state.incognitoMode = settings.incognitoMode;
    try {
      state.currentModel = localStorage.getItem(KEYS.model) || MODELS[0];
    } catch (e) {
      state.currentModel = MODELS[0];
    }
    if (MODELS.indexOf(state.currentModel) === -1) state.currentModel = MODELS[0];
    if (!state.incognitoMode) state.messages = readMessages();

    if (setupSpeech()) el.toggleVoice.hidden = false;

    el.overlay.addEventListener("click", function () {
      setHidden(!state.isHidden);
    });
    document.addEventListener("touchend", onTouchEnd);

    el.clearChat.addEventListener("click", clearChat);
    el.openSettings.addEventListener("click", openSettings);
    el.closeSettings.addEventListener("click", closeSettings);
    el.cancelSettings.addEventListener("click", closeSettings);
    el.saveSettings.addEventListener("click", saveSettingsFromModal);
    el.welcomeCta.addEventListener("click", openSettings);

    el.settingsModal.addEventListener("click", function (event) {
      if (event.target === el.settingsModal) closeSettings();
    });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !el.settingsModal.hidden) closeSettings();
    });

    el.toggleApiKey.addEventListener("click", function () {
      var hidden = el.apiKeyInput.type === "password";
      el.apiKeyInput.type = hidden ? "text" : "password";
      el.apiKeyEye.hidden = !hidden;
      el.apiKeyEyeOff.hidden = hidden;
    });

    el.incognitoToggle.addEventListener("click", function () {
      var checked = el.incognitoToggle.getAttribute("aria-checked") === "true";
      el.incognitoToggle.setAttribute("aria-checked", checked ? "false" : "true");
    });

    el.attachFile.addEventListener("click", function () {
      el.fileInput.click();
    });
    el.attachFolder.addEventListener("click", function () {
      el.folderInput.click();
    });
    el.fileInput.addEventListener("change", function (event) {
      handleFiles(event.target.files);
      event.target.value = "";
    });
    el.folderInput.addEventListener("change", function (event) {
      handleFiles(event.target.files);
      event.target.value = "";
    });
    el.captureScreen.addEventListener("click", captureScreen);
    el.toggleVoice.addEventListener("click", toggleVoice);

    el.messageInput.addEventListener("input", function () {
      autoResize();
      updateComposer();
    });
    el.messageInput.addEventListener("keydown", function (event) {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        handleSend();
      }
    });
    el.sendButton.addEventListener("click", handleSend);

    applyIncognito();
    renderMessages();
    renderAttachmentPreview();
    renderIncognito();
    autoResize();
    updateComposer();
  }

  window.SuperBot = {
    state: state,
    getApiUrl: apiUrl,
    formatMessages: formatMessages,
    readSettings: readSettings,
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
