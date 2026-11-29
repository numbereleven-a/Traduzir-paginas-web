"use strict";

(function () {
  const OFFSCREEN_DOCUMENT_PATH = "off_screen.html";
  let creating; // A global promise to avoid concurrency issues

  async function hasOffscreenDocument(path) {
    if (!("offscreen" in chrome)) {
      return false;
    }
    const offscreenUrl = chrome.runtime.getURL(path);
    const existingContexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [offscreenUrl],
    });
    return existingContexts.length > 0;
  }

  async function setupOffscreenDocument(path) {
    if (!("offscreen" in chrome)) {
      return false;
    }
    if (await hasOffscreenDocument(path)) {
      return true;
    }

    // create offscreen document
    if (creating) {
      await creating;
    } else {
      creating = chrome.offscreen.createDocument({
        url: path,
        reasons: ["AUDIO_PLAYBACK"],
        justification: "Enable text-to-speech functionality on any website.",
      });
      try {
        await creating;
      } finally {
        creating = null;
      }
    }
    return true;
  }

  function sendToOffscreenIfOpen(messages) {
    hasOffscreenDocument(OFFSCREEN_DOCUMENT_PATH)
      .then((exists) => {
        if (!exists) return;
        for (const message of messages) {
          chrome.runtime.sendMessage(message, checkedLastError);
        }
      })
      .catch(console.error);
  }

  // Listen for messages coming from contentScript or other scripts.
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "textToSpeech") {
      Promise.all([
        twpConfig.onReady(),
        setupOffscreenDocument(OFFSCREEN_DOCUMENT_PATH),
      ])
        .then(([, ready]) => {
          if (!ready) {
            sendResponse();
            return;
          }
          const service =
            twpConfig.get("textToSpeechService") === "bing" ? "bing" : "google";
          chrome.runtime.sendMessage(
            {
              action: `offscreen_${service}_ttsSpeed`,
              speed: twpConfig.get("ttsSpeed"),
            },
            checkedLastError
          );
          chrome.runtime.sendMessage(
            {
              action: `offscreen_${service}_ttsVolume`,
              volume: twpConfig.get("ttsVolume"),
            },
            checkedLastError
          );
          chrome.runtime.sendMessage(
            {
              action: `offscreen_${service}_textToSpeech`,
              text: request.text,
              targetLanguage: request.targetLanguage,
            },
            () => {
              checkedLastError();
              sendResponse();
            }
          );
        })
        .catch((e) => {
          console.error(e);
          sendResponse();
        });

      return true;
    } else if (request.action === "stopAudio") {
      sendToOffscreenIfOpen([
        { action: "offscreen_google_stopAll" },
        { action: "offscreen_bing_stopAll" },
      ]);
    }
  });

  // Listen for changes to the audio speed setting and apply it immediately.
  twpConfig.onReady(() => {
    twpConfig.onChanged((name, newvalue) => {
      if (name === "ttsSpeed") {
        sendToOffscreenIfOpen([
          { action: "offscreen_google_ttsSpeed", speed: newvalue },
          { action: "offscreen_bing_ttsSpeed", speed: newvalue },
        ]);
      } else if (name === "ttsVolume") {
        sendToOffscreenIfOpen([
          { action: "offscreen_google_ttsVolume", volume: newvalue },
          { action: "offscreen_bing_ttsVolume", volume: newvalue },
        ]);
      }
    });
  });
})();
