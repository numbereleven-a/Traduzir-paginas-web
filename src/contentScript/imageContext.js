(() => {
  let contextImage;
  document.addEventListener("contextmenu", (event) => {
    contextImage = null;
    const hits = document.elementsFromPoint(event.clientX, event.clientY);
    for (const hit of hits) {
      const images = hit instanceof HTMLImageElement ? [hit] : hit.querySelectorAll("img");
      for (const image of images) {
        const rect = image.getBoundingClientRect();
        if (image.naturalWidth && event.clientX >= rect.left && event.clientX <= rect.right &&
          event.clientY >= rect.top && event.clientY <= rect.bottom) {
          contextImage = image;
          break;
        }
      }
      if (contextImage) break;
    }
  }, true);
  chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (request.action === "getContextImage") {
      sendResponse(contextImage && (contextImage.currentSrc || contextImage.src));
    } else if (request.action === "readContextBlobImage") {
      const matches = (image) => image && (image.currentSrc || image.src) === request.url;
      const image = matches(contextImage) ? contextImage : Array.from(document.images).find(matches);
      if (!image || !request.url.startsWith("blob:")) return sendResponse(null);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext("2d").drawImage(image, 0, 0);
        sendResponse(canvas.toDataURL("image/png"));
      } catch {
        sendResponse(null);
      }
    }
  });
})();
