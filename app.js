const state = {
  file: null,
  image: null,
  imageUrl: "",
  engine: "bezier",
  mode: "bw",
  background: "transparent",
  detail: 7,
  simplify: 42,
  svg: "",
  shapeCount: 0,
  viewBox: "",
};

const els = {
  fileInput: document.querySelector("#fileInput"),
  fileStatus: document.querySelector("#fileStatus"),
  dropZone: document.querySelector("#dropZone"),
  sourcePreview: document.querySelector("#sourcePreview"),
  sourceEmpty: document.querySelector("#sourceEmpty"),
  resultPreview: document.querySelector("#resultPreview"),
  resultEmpty: document.querySelector("#resultEmpty"),
  generateButton: document.querySelector("#generateButton"),
  downloadButton: document.querySelector("#downloadButton"),
  copyButton: document.querySelector("#copyButton"),
  resetButton: document.querySelector("#resetButton"),
  detailInput: document.querySelector("#detailInput"),
  simplifyInput: document.querySelector("#simplifyInput"),
  detailValue: document.querySelector("#detailValue"),
  simplifyValue: document.querySelector("#simplifyValue"),
  svgSize: document.querySelector("#svgSize"),
  shapeCount: document.querySelector("#shapeCount"),
  viewBoxSize: document.querySelector("#viewBoxSize"),
  logList: document.querySelector("#logList"),
};

function addLog(message) {
  const item = document.createElement("li");
  item.textContent = message;
  els.logList.prepend(item);
  while (els.logList.children.length > 7) {
    els.logList.lastElementChild.remove();
  }
}

function setSegments(selector, attr, value) {
  document.querySelectorAll(selector).forEach((button) => {
    const active = button.dataset[attr] === value;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
}

function formatBytes(bytes) {
  if (!bytes) return "-";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function escapeXml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function componentToHex(value) {
  return Math.max(0, Math.min(255, value)).toString(16).padStart(2, "0");
}

function rgbToHex(r, g, b) {
  return `#${componentToHex(r)}${componentToHex(g)}${componentToHex(b)}`;
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith("image/")) {
      reject(new Error("Il file selezionato non e un'immagine."));
      return;
    }

    const image = new Image();
    const url = URL.createObjectURL(file);

    image.onload = () => resolve({ image, url });
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Impossibile leggere questa immagine."));
    };
    image.src = url;
  });
}

async function handleFile(file) {
  try {
    const { image, url } = await loadImageFromFile(file);

    if (state.imageUrl) URL.revokeObjectURL(state.imageUrl);
    state.file = file;
    state.image = image;
    state.imageUrl = url;
    state.svg = "";
    state.shapeCount = 0;
    state.viewBox = "";

    els.sourcePreview.src = url;
    els.sourcePreview.style.display = "block";
    els.sourceEmpty.style.display = "none";
    els.fileStatus.textContent = `${file.name} · ${image.naturalWidth} x ${image.naturalHeight}px`;
    els.generateButton.disabled = false;
    els.downloadButton.disabled = true;
    els.copyButton.disabled = true;
    els.resultPreview.querySelector("svg")?.remove();
    els.resultEmpty.style.display = "flex";
    els.svgSize.textContent = "-";
    els.shapeCount.textContent = "-";
    els.viewBoxSize.textContent = "-";
    addLog(`Caricata ${file.name}.`);
  } catch (error) {
    addLog(error.message);
  }
}

function getTargetSize(image, detail) {
  const maxSide = Math.round(120 + detail * 58);
  const longest = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = Math.min(1, maxSide / longest);
  return {
    width: Math.max(1, Math.round(image.naturalWidth * scale)),
    height: Math.max(1, Math.round(image.naturalHeight * scale)),
  };
}

function quantize(value, levels) {
  if (levels <= 1) return 0;
  return Math.round((value / 255) * (levels - 1)) * (255 / (levels - 1));
}

function getFill(r, g, b, a) {
  if (state.background === "transparent" && a < 28) return null;

  const alpha = a / 255;
  let red = r;
  let green = g;
  let blue = b;

  if (state.background === "white" && a < 255) {
    red = Math.round(red * alpha + 255 * (1 - alpha));
    green = Math.round(green * alpha + 255 * (1 - alpha));
    blue = Math.round(blue * alpha + 255 * (1 - alpha));
  }

  const luma = Math.round(0.2126 * red + 0.7152 * green + 0.0722 * blue);

  if (state.mode === "bw") {
    if (state.background === "transparent" && luma >= 128) return null;
    return luma >= 128 ? "#ffffff" : "#111111";
  }

  if (state.background === "transparent" && isNearWhite(red, green, blue)) return null;

  if (state.mode === "gray") {
    const levels = Math.max(3, Math.round(14 - state.simplify / 10));
    const gray = Math.round(quantize(luma, levels));
    return rgbToHex(gray, gray, gray);
  }

  const levels = Math.max(3, Math.round(13 - state.simplify / 11));
  return rgbToHex(
    Math.round(quantize(red, levels)),
    Math.round(quantize(green, levels)),
    Math.round(quantize(blue, levels))
  );
}

function rasterizeImage(image, preprocess = false) {
  const { width, height } = getTargetSize(image, state.detail);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d", { willReadFrequently: true });

  canvas.width = width;
  canvas.height = height;
  context.clearRect(0, 0, width, height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = state.detail > 6 ? "high" : "medium";
  context.drawImage(image, 0, 0, width, height);

  const imageData = context.getImageData(0, 0, width, height);

  if (preprocess) {
    preprocessImageData(imageData);
  }

  return {
    width,
    height,
    data: imageData.data,
  };
}

function isNearWhite(red, green, blue) {
  const luma = 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  const spread = Math.max(red, green, blue) - Math.min(red, green, blue);

  return luma >= 248 && spread <= 12;
}

function preprocessImageData(imageData) {
  const data = imageData.data;
  const grayLevels = Math.max(3, Math.round(14 - state.simplify / 10));
  const colorLevels = Math.max(3, Math.round(13 - state.simplify / 11));

  for (let index = 0; index < data.length; index += 4) {
    const alpha = data[index + 3] / 255;
    let red = data[index];
    let green = data[index + 1];
    let blue = data[index + 2];

    if (state.background === "transparent" && data[index + 3] < 28) {
      data[index] = 255;
      data[index + 1] = 255;
      data[index + 2] = 255;
      data[index + 3] = 0;
      continue;
    }

    if (state.background === "white" && data[index + 3] < 255) {
      red = Math.round(red * alpha + 255 * (1 - alpha));
      green = Math.round(green * alpha + 255 * (1 - alpha));
      blue = Math.round(blue * alpha + 255 * (1 - alpha));
    }

    const luma = Math.round(0.2126 * red + 0.7152 * green + 0.0722 * blue);

    if (state.mode === "bw") {
      const value = luma >= 128 ? 255 : 17;
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
    } else if (state.mode === "gray") {
      const value = Math.round(quantize(luma, grayLevels));
      data[index] = value;
      data[index + 1] = value;
      data[index + 2] = value;
    } else {
      data[index] = Math.round(quantize(red, colorLevels));
      data[index + 1] = Math.round(quantize(green, colorLevels));
      data[index + 2] = Math.round(quantize(blue, colorLevels));
    }

    data[index + 3] = state.background === "white" ? 255 : data[index + 3];
  }

  return imageData;
}

function mergeRuns(raster) {
  const active = new Map();
  const completed = [];
  const minArea = state.mode === "bw" ? 1 : Math.max(1, Math.round(state.simplify / 34));

  for (let y = 0; y < raster.height; y += 1) {
    const currentKeys = new Set();
    let runFill = null;
    let runX = 0;

    const finishRun = (endX) => {
      if (!runFill) return;
      const width = endX - runX;
      if (width <= 0) return;

      const key = `${runFill}|${runX}|${width}`;
      currentKeys.add(key);

      if (active.has(key)) {
        active.get(key).h += 1;
      } else {
        active.set(key, { x: runX, y, w: width, h: 1, fill: runFill });
      }
    };

    for (let x = 0; x < raster.width; x += 1) {
      const index = (y * raster.width + x) * 4;
      const fill = getFill(raster.data[index], raster.data[index + 1], raster.data[index + 2], raster.data[index + 3]);

      if (fill !== runFill) {
        finishRun(x);
        runFill = fill;
        runX = x;
      }
    }

    finishRun(raster.width);

    Array.from(active.entries()).forEach(([key, rect]) => {
      if (!currentKeys.has(key)) {
        if (rect.w * rect.h >= minArea) completed.push(rect);
        active.delete(key);
      }
    });
  }

  active.forEach((rect) => {
    if (rect.w * rect.h >= minArea) completed.push(rect);
  });

  return completed;
}

function buildSvg(rects, width, height) {
  const groups = new Map();
  rects.forEach((rect) => {
    if (!groups.has(rect.fill)) groups.set(rect.fill, []);
    groups.get(rect.fill).push(`M${rect.x} ${rect.y}h${rect.w}v${rect.h}h-${rect.w}z`);
  });

  const background = state.background === "white" ? `<rect width="${width}" height="${height}" fill="#ffffff"/>` : "";
  const paths = Array.from(groups.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fill, commands]) => `<path fill="${fill}" d="${commands.join("")}"/>`)
    .join("");

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" shape-rendering="crispEdges" role="img" aria-label="${escapeXml(state.file?.name || "Immagine vettoriale")}">`,
    background,
    paths,
    "</svg>",
  ].join("");
}

function getBezierOptions() {
  const detailFactor = state.detail / 10;
  const simplifyFactor = state.simplify / 100;

  const numberofcolors = {
    bw: 2,
    gray: Math.round(3 + detailFactor * 8 - simplifyFactor * 3),
    color: Math.round(4 + detailFactor * 28 - simplifyFactor * 10),
  }[state.mode];

  return {
    ltres: Math.max(0.15, 2.2 - detailFactor * 1.55 + simplifyFactor * 1.15),
    qtres: Math.max(0.15, 2.1 - detailFactor * 1.45 + simplifyFactor * 1.05),
    pathomit: Math.max(1, Math.round(1 + simplifyFactor * 18 - detailFactor * 2)),
    numberofcolors: Math.max(2, numberofcolors),
    colorquantcycles: state.mode === "bw" ? 1 : 3,
    colorsampling: 0,
    mincolorratio: state.mode === "color" ? 0.001 : 0,
    rightangleenhance: false,
    linefilter: true,
    strokewidth: 0,
    roundcoords: state.detail > 7 ? 2 : 1,
    viewbox: true,
    desc: false,
  };
}

function getSvgPathColor(path) {
  const rgbMatch = path.match(/fill="rgb\((\d+),(\d+),(\d+)\)"/);
  if (rgbMatch) {
    return {
      red: Number(rgbMatch[1]),
      green: Number(rgbMatch[2]),
      blue: Number(rgbMatch[3]),
    };
  }

  const hexMatch = path.match(/fill="#([0-9a-f]{6})"/i);
  if (!hexMatch) return null;

  return {
    red: Number.parseInt(hexMatch[1].slice(0, 2), 16),
    green: Number.parseInt(hexMatch[1].slice(2, 4), 16),
    blue: Number.parseInt(hexMatch[1].slice(4, 6), 16),
  };
}

function shouldDropBezierPath(path) {
  const opacityMatch = path.match(/opacity="([^"]+)"/);
  const opacity = opacityMatch ? Number(opacityMatch[1]) : 1;
  if (Number.isFinite(opacity) && opacity <= 0.01) return true;

  if (state.background !== "transparent") return false;

  const color = getSvgPathColor(path);
  if (!color) return false;

  if (state.mode === "bw") {
    const luma = 0.2126 * color.red + 0.7152 * color.green + 0.0722 * color.blue;
    return luma >= 128;
  }

  return isNearWhite(color.red, color.green, color.blue);
}

function normalizeBezierSvg(svg, width, height) {
  const background = state.background === "white" ? `<rect width="${width}" height="${height}" fill="#ffffff"/>` : "";
  const labelled = svg
    .replace(/<svg /, `<svg width="${width}" height="${height}" role="img" aria-label="${escapeXml(state.file?.name || "Immagine vettoriale")}" `)
    .replace(/ desc="Created with imagetracer\.js version [^"]+"/, "")
    .replace(/<path\b[^>]*>/g, (path) => (shouldDropBezierPath(path) ? "" : path))
    .replace(">", `>${background}`);

  return labelled;
}

function traceBezier() {
  if (!window.ImageTracer) {
    throw new Error("Motore Bezier non disponibile.");
  }

  const raster = rasterizeImage(state.image, true);
  const svg = window.ImageTracer.imagedataToSVG(
    {
      width: raster.width,
      height: raster.height,
      data: raster.data,
    },
    getBezierOptions()
  );
  const normalizedSvg = normalizeBezierSvg(svg, raster.width, raster.height);

  return {
    svg: normalizedSvg,
    shapeCount: (normalizedSvg.match(/<path/g) || []).length,
    width: raster.width,
    height: raster.height,
    engineLabel: "Bezier",
  };
}

function tracePixel() {
  const raster = rasterizeImage(state.image);
  const rects = mergeRuns(raster);

  return {
    svg: buildSvg(rects, raster.width, raster.height),
    shapeCount: rects.length,
    width: raster.width,
    height: raster.height,
    engineLabel: "Pixel",
  };
}

function generateSvg() {
  if (!state.image) return;

  els.generateButton.disabled = true;
  els.generateButton.textContent = "Conversione...";

  window.setTimeout(() => {
    try {
      const result = state.engine === "bezier" ? traceBezier() : tracePixel();

      state.svg = result.svg;
      state.shapeCount = result.shapeCount;
      state.viewBox = `${result.width} x ${result.height}`;

      els.resultPreview.querySelector("svg")?.remove();
      els.resultEmpty.style.display = "none";
      els.resultPreview.insertAdjacentHTML("afterbegin", result.svg);
      els.downloadButton.disabled = false;
      els.copyButton.disabled = false;
      els.svgSize.textContent = formatBytes(new Blob([result.svg]).size);
      els.shapeCount.textContent = result.shapeCount.toLocaleString("it-IT");
      els.viewBoxSize.textContent = state.viewBox;
      addLog(
        `Generato SVG ${result.engineLabel}, ${state.mode}, sfondo ${state.background}, ${result.shapeCount.toLocaleString("it-IT")} tracciati.`
      );
    } catch (error) {
      addLog(`Errore: ${error.message}`);
    } finally {
      els.generateButton.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v4"/><path d="M12 18v4"/><path d="M4.9 4.9 7.7 7.7"/><path d="m16.3 16.3 2.8 2.8"/><path d="M2 12h4"/><path d="M18 12h4"/><path d="m4.9 19.1 2.8-2.8"/><path d="m16.3 7.7 2.8-2.8"/></svg>Genera SVG`;
      els.generateButton.disabled = !state.image;
    }
  }, 40);
}

function downloadSvg() {
  if (!state.svg) return;

  const blob = new Blob([state.svg], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const baseName = (state.file?.name || "immagine").replace(/\.[^.]+$/, "");

  link.href = url;
  link.download = `${baseName}-${state.engine}-${state.mode}-${state.background}.svg`;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  addLog("Download SVG avviato.");
}

async function copySvg() {
  if (!state.svg) return;

  try {
    await navigator.clipboard.writeText(state.svg);
    addLog("Codice SVG copiato negli appunti.");
  } catch {
    addLog("Copia non disponibile in questo browser.");
  }
}

function resetApp() {
  if (state.imageUrl) URL.revokeObjectURL(state.imageUrl);
  state.file = null;
  state.image = null;
  state.imageUrl = "";
  state.svg = "";
  state.shapeCount = 0;
  state.viewBox = "";
  els.fileInput.value = "";
  els.fileStatus.textContent = "Nessuna immagine caricata";
  els.sourcePreview.removeAttribute("src");
  els.sourcePreview.style.display = "none";
  els.sourceEmpty.style.display = "flex";
  els.resultPreview.querySelector("svg")?.remove();
  els.resultEmpty.style.display = "flex";
  els.generateButton.disabled = true;
  els.downloadButton.disabled = true;
  els.copyButton.disabled = true;
  els.svgSize.textContent = "-";
  els.shapeCount.textContent = "-";
  els.viewBoxSize.textContent = "-";
  els.logList.innerHTML = "<li>Carica un'immagine per iniziare.</li>";
}

els.fileInput.addEventListener("change", (event) => {
  handleFile(event.target.files[0]);
});

["dragenter", "dragover"].forEach((eventName) => {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.add("dragover");
  });
});

["dragleave", "drop"].forEach((eventName) => {
  els.dropZone.addEventListener(eventName, (event) => {
    event.preventDefault();
    els.dropZone.classList.remove("dragover");
  });
});

els.dropZone.addEventListener("drop", (event) => {
  handleFile(event.dataTransfer.files[0]);
});

document.querySelectorAll("[data-engine]").forEach((button) => {
  button.addEventListener("click", () => {
    state.engine = button.dataset.engine;
    setSegments("[data-engine]", "engine", state.engine);
    if (state.image) generateSvg();
  });
});

document.querySelectorAll("[data-mode]").forEach((button) => {
  button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    setSegments("[data-mode]", "mode", state.mode);
    if (state.image) generateSvg();
  });
});

document.querySelectorAll("[data-background]").forEach((button) => {
  button.addEventListener("click", () => {
    state.background = button.dataset.background;
    setSegments("[data-background]", "background", state.background);
    if (state.image) generateSvg();
  });
});

els.detailInput.addEventListener("input", () => {
  state.detail = Number(els.detailInput.value);
  els.detailValue.textContent = state.detail;
});

els.detailInput.addEventListener("change", () => {
  if (state.image) generateSvg();
});

els.simplifyInput.addEventListener("input", () => {
  state.simplify = Number(els.simplifyInput.value);
  els.simplifyValue.textContent = state.simplify;
});

els.simplifyInput.addEventListener("change", () => {
  if (state.image) generateSvg();
});

els.generateButton.addEventListener("click", generateSvg);
els.downloadButton.addEventListener("click", downloadSvg);
els.copyButton.addEventListener("click", copySvg);
els.resetButton.addEventListener("click", resetApp);
