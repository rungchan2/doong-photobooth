import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

const h = React.createElement;
const appName = "Judy's Funny Booth";

const presets = [
  {
    id: "bounce",
    label: "통통",
    tip: "입을 벌리면 이미지가 통통 튀어요.",
    icon: [
      h("path", { key: "a", d: "M12 3v18" }),
      h("path", { key: "b", d: "m7 8 5-5 5 5" }),
      h("path", { key: "c", d: "m7 16 5 5 5-5" }),
    ],
  },
  {
    id: "follow",
    label: "따라오기",
    tip: "움직이면 이미지가 옆에서 따라와요.",
    icon: [
      h("path", { key: "a", d: "M4 12h14" }),
      h("path", { key: "b", d: "m13 7 5 5-5 5" }),
      h("circle", { key: "c", cx: "6", cy: "12", r: "2" }),
    ],
  },
  {
    id: "burst",
    label: "뿜기",
    tip: "한 손 또는 양손의 손바닥을 펴면 이미지가 뿜어져 나와요.",
    icon: [
      h("path", { key: "a", d: "M12 12 4 4" }),
      h("path", { key: "b", d: "m12 12 8-8" }),
      h("path", { key: "c", d: "M12 12v9" }),
      h("path", { key: "d", d: "M12 12 4 20" }),
      h("path", { key: "e", d: "m12 12 8 8" }),
    ],
  },
  {
    id: "popup",
    label: "팝업",
    tip: "손바닥을 펼치면 이미지가 크게 나타나요.",
    icon: [
      h("path", { key: "a", d: "M12 5v14" }),
      h("path", { key: "b", d: "M5 12h14" }),
      h("circle", { key: "c", cx: "12", cy: "12", r: "7" }),
    ],
  },
];

const defaultAssets = [
  { id: "snow", label: "눈송이", src: makeAssetSvg("#bff6ff", "snow"), builtIn: true },
  { id: "heart", label: "하트", src: makeAssetSvg("#ff6b8a", "heart"), builtIn: true },
  { id: "star", label: "별", src: makeAssetSvg("#ffcf5d", "star"), builtIn: true },
  { id: "spark", label: "반짝", src: makeAssetSvg("#55d7c2", "spark"), builtIn: true },
];

function App() {
  const [assets, setAssets] = useState([]);
  const [selectedAssetId, setSelectedAssetId] = useState("snow");
  const [selectedPresetId, setSelectedPresetId] = useState("bounce");
  const [shotCount, setShotCount] = useState(1);
  const [grayscale, setGrayscale] = useState(false);
  const [captures, setCaptures] = useState([]);
  const [assetScales, setAssetScales] = useState({});
  const [countdown, setCountdown] = useState(null);
  const [dragging, setDragging] = useState(false);
  const canvasRef = useRef(null);
  const videoRef = useRef(null);
  const runtimeRef = useRef(createRuntimeState());
  const countdownTimerRef = useRef(null);
  const selectedAssetScaleRef = useRef(1);

  const selectedPreset = useMemo(
    () => presets.find((preset) => preset.id === selectedPresetId) || presets[0],
    [selectedPresetId],
  );
  const selectedAssetScale = assetScales[selectedAssetId] || 1;

  useEffect(() => {
    selectedAssetScaleRef.current = selectedAssetScale;
  }, [selectedAssetScale]);

  useEffect(() => {
    let cancelled = false;
    loadSharedStore().then(({ assetScales: sharedAssetScales, captures: sharedCaptures, hiddenDefaultAssets, uploadedAssets }) => {
      if (cancelled) return;

      const assetModels = [
        ...defaultAssets.filter((asset) => !hiddenDefaultAssets.includes(asset.id)),
        ...uploadedAssets.map((asset) => ({ ...asset, builtIn: false })),
      ];

      Promise.all(assetModels.map(loadAsset)).then((loadedAssets) => {
        if (cancelled) return;
        setAssets(loadedAssets);
        setCaptures(normalizeStoredCaptures(sharedCaptures));
        setAssetScales(sharedAssetScales);
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    runtimeRef.current.selectedAssetId = selectedAssetId;
    runtimeRef.current.selectedPresetId = selectedPresetId;
    runtimeRef.current.grayscale = grayscale;
    runtimeRef.current.assets = assets;
    runtimeRef.current.assetScales = assetScales;
  }, [assetScales, assets, grayscale, selectedAssetId, selectedPresetId]);

  const updateAssetScale = useCallback(
    (scale, shouldSave = true) => {
      if (!selectedAssetId) return;
      const nextScale = clampScale(scale);
      selectedAssetScaleRef.current = nextScale;
      setAssetScales((current) => ({ ...current, [selectedAssetId]: nextScale }));
      if (shouldSave) saveSharedAssetScale(selectedAssetId, nextScale);
    },
    [selectedAssetId],
  );

  useEffect(() => {
    runtimeRef.current.onGestureScaleChange = (scale) => updateAssetScale(scale, false);
    runtimeRef.current.onGestureScaleCommit = (scale) => updateAssetScale(scale, true);
  }, [updateAssetScale]);

  useEffect(() => {
    const cleanup = startBooth({
      canvas: canvasRef.current,
      video: videoRef.current,
      runtime: runtimeRef.current,
      onCameraBlocked: () => {
        runtimeRef.current.status = "카메라 권한을 허용하면 실시간 포토부스를 시작할 수 있어요.";
      },
    });
    return cleanup;
  }, []);

  const captureNow = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const capture = {
      id: `shot-${Date.now()}`,
      src: canvas.toDataURL("image/png"),
      createdAt: new Date().toISOString(),
    };
    setCaptures((current) => [...current, capture]);
    saveSharedCapture(capture);
  }, []);

  const startCountdownCapture = useCallback(() => {
    if (countdownTimerRef.current) return;

    let nextValue = 3;
    setCountdown(nextValue);
    countdownTimerRef.current = window.setInterval(() => {
      nextValue -= 1;
      if (nextValue > 0) {
        setCountdown(nextValue);
        return;
      }

      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdown(null);
      captureNow();
    }, 1000);
  }, [captureNow]);

  useEffect(() => {
    return () => {
      if (countdownTimerRef.current) window.clearInterval(countdownTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.code === "Space" && !event.repeat) {
        event.preventDefault();
        startCountdownCapture();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [startCountdownCapture]);

  const addUploadedAsset = useCallback(async (file) => {
    const src = await readFileAsDataUrl(file);
    const asset = await loadAsset({
      id: `upload-${Date.now()}`,
      label: file.name.replace(/\.[^.]+$/, "").slice(0, 12) || "업로드",
      src,
      builtIn: false,
    });
    setAssets((current) => [...current, asset]);
    saveSharedAsset(stripRuntimeAsset(asset));
    setSelectedAssetId(asset.id);
  }, []);

  const deleteAsset = useCallback(
    (assetId) => {
      const target = assets.find((asset) => asset.id === assetId);
      if (!target) return;

      const nextAssets = assets.filter((asset) => asset.id !== assetId);
      setAssets(nextAssets);
      if (assetId === selectedAssetId) setSelectedAssetId(nextAssets[0]?.id || "");
      deleteSharedAsset(assetId);
      setAssetScales((current) => {
        const nextScales = { ...current };
        delete nextScales[assetId];
        return nextScales;
      });
    },
    [assets, selectedAssetId],
  );

  const deleteShot = useCallback((shotId) => {
    setCaptures((current) => current.filter((shot) => shot.id !== shotId));
    deleteSharedCapture(shotId);
  }, []);

  const handleShotCount = (count) => {
    setShotCount(count);
  };

  const handleDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    const file = [...event.dataTransfer.files].find((item) => item.type.startsWith("image/"));
    if (file) addUploadedAsset(file);
  };

  const pinchRef = useRef({ pointers: new Map(), distance: 0, scale: 1 });

  const handlePointerDown = (event) => {
    pinchRef.current.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  const handlePointerMove = (event) => {
    if (!pinchRef.current.pointers.has(event.pointerId)) return;
    pinchRef.current.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = [...pinchRef.current.pointers.values()];
    if (points.length !== 2) return;

    const distance = pointDistance(points[0], points[1]);
    if (!pinchRef.current.distance) {
      pinchRef.current.distance = distance;
      pinchRef.current.scale = selectedAssetScaleRef.current;
      return;
    }
    const nextScale = pinchRef.current.scale * (distance / pinchRef.current.distance);
    selectedAssetScaleRef.current = clampScale(nextScale);
    updateAssetScale(nextScale, false);
  };

  const handlePointerEnd = (event) => {
    pinchRef.current.pointers.delete(event.pointerId);
    if (pinchRef.current.distance) updateAssetScale(selectedAssetScaleRef.current, true);
    if (pinchRef.current.pointers.size < 2) {
      pinchRef.current.distance = 0;
      pinchRef.current.scale = selectedAssetScaleRef.current;
    }
  };

  const handleWheel = (event) => {
    if (!event.ctrlKey) return;
    event.preventDefault();
    const direction = event.deltaY > 0 ? -0.08 : 0.08;
    updateAssetScale(selectedAssetScaleRef.current + direction);
  };

  return h(
    "main",
    { className: "app-shell" },
    h(
      "section",
      {
        className: `booth${dragging ? " is-dragging" : ""}`,
        "aria-label": appName,
        onDragEnter: (event) => {
          event.preventDefault();
          setDragging(true);
        },
        onDragOver: (event) => event.preventDefault(),
        onDragLeave: (event) => {
          event.preventDefault();
          setDragging(false);
        },
        onDrop: handleDrop,
        onPointerCancel: handlePointerEnd,
        onPointerDown: handlePointerDown,
        onPointerMove: handlePointerMove,
        onPointerUp: handlePointerEnd,
        onWheel: handleWheel,
      },
      h("video", { ref: videoRef, id: "camera", playsInline: true, muted: true }),
      h("canvas", { ref: canvasRef, id: "stage", width: 1280, height: 720 }),
      h(ControlBar, { grayscale, onShotCount: handleShotCount, setGrayscale, shotCount }),
      h("p", { className: "guide-tip", "aria-live": "polite" }, selectedPreset.tip),
      countdown ? h("div", { className: "countdown-overlay", "aria-live": "assertive" }, countdown) : null,
      h(AssetPanel, {
        addUploadedAsset,
        assets,
        deleteAsset,
        selectedAssetId,
        selectedAssetScale,
        setSelectedAssetId,
        updateAssetScale,
      }),
      h(PresetPanel, { selectedPresetId, setSelectedPresetId }),
      h(
        "footer",
        { className: "shoot-bar" },
        h("button", {
          id: "captureButton",
          className: "capture-button",
          type: "button",
          "aria-label": "촬영",
          disabled: countdown !== null,
          onClick: startCountdownCapture,
        }),
      ),
      h("div", { id: "dropHint", className: "drop-hint" }, "PNG 이미지를 여기에 놓으세요"),
    ),
    h(ResultStrip, { captures, deleteShot }),
  );
}

function ControlBar({ grayscale, onShotCount, setGrayscale, shotCount }) {
  return h(
    "header",
    { className: "control-bar", "aria-label": "촬영 설정" },
    h("div", { className: "brand" }, h("span", { className: "brand-mark" }), h("strong", null, appName)),
    h(
      "div",
      { className: "segments", role: "group", "aria-label": "컷수 선택" },
      [1, 4].map((count) =>
        h(
          "button",
          {
            key: count,
            className: `segment${shotCount === count ? " is-active" : ""}`,
            type: "button",
            onClick: () => onShotCount(count),
          },
          `${count}컷`,
        ),
      ),
    ),
    h(
      "button",
      {
        id: "monoToggle",
        className: "icon-toggle",
        type: "button",
        "aria-pressed": String(grayscale),
        onClick: () => setGrayscale((value) => !value),
      },
      h("span", { className: "toggle-dot" }),
      "흑백",
    ),
  );
}

function AssetPanel({ addUploadedAsset, assets, deleteAsset, selectedAssetId, selectedAssetScale, setSelectedAssetId, updateAssetScale }) {
  return h(
    "aside",
    { className: "asset-panel", "aria-label": "이미지 선택" },
    h("div", { className: "panel-title" }, h("span", null, "Step 1"), h("strong", null, "Assets")),
    h(
      "div",
      { id: "assetList", className: "asset-list" },
      assets.map((asset) =>
        h(
          "div",
          { key: asset.id, className: "asset-item" },
          h(
            "button",
            {
              className: `asset-tile${asset.id === selectedAssetId ? " is-active" : ""}`,
              type: "button",
              title: asset.label,
              onClick: () => setSelectedAssetId(asset.id),
            },
            h("img", { src: asset.src, alt: asset.label }),
          ),
          h(
            "button",
            {
              className: "mini-action asset-delete",
              type: "button",
              title: `${asset.label} 삭제`,
              "aria-label": `${asset.label} 삭제`,
              onClick: () => deleteAsset(asset.id),
            },
            "×",
          ),
        ),
      ),
    ),
    h(
      "label",
      { className: "upload-tile", htmlFor: "assetUpload" },
      h("input", {
        id: "assetUpload",
        type: "file",
        accept: "image/png,image/webp,image/jpeg",
        onChange: (event) => {
          const [file] = event.target.files;
          if (file) addUploadedAsset(file);
          event.target.value = "";
        },
      }),
      h("span", null, "+"),
    ),
    h(
      "div",
      { className: "size-control" },
      h(
        "label",
        { htmlFor: "assetScale" },
        h("span", null, "크기"),
        h("strong", null, `${Math.round(selectedAssetScale * 100)}%`),
      ),
      h("input", {
        id: "assetScale",
        type: "range",
        min: "45",
        max: "300",
        value: Math.round(selectedAssetScale * 100),
        onChange: (event) => updateAssetScale(Number(event.target.value) / 100, false),
        onPointerUp: (event) => updateAssetScale(Number(event.currentTarget.value) / 100, true),
        onKeyUp: (event) => updateAssetScale(Number(event.currentTarget.value) / 100, true),
      }),
    ),
  );
}

function PresetPanel({ selectedPresetId, setSelectedPresetId }) {
  return h(
    "aside",
    { className: "preset-panel", "aria-label": "동작 선택" },
    h("div", { className: "panel-title" }, h("span", null, "Step 2"), h("strong", null, "Presets")),
    h(
      "div",
      { id: "presetList", className: "preset-list" },
      presets.map((preset) =>
        h(
          "button",
          {
            key: preset.id,
            className: `preset-tile${preset.id === selectedPresetId ? " is-active" : ""}`,
            type: "button",
            onClick: () => setSelectedPresetId(preset.id),
          },
          h("svg", { viewBox: "0 0 24 24", fill: "none", strokeWidth: "2", strokeLinecap: "round", strokeLinejoin: "round" }, preset.icon),
          h("span", null, preset.label),
        ),
      ),
    ),
  );
}

function ResultStrip({ captures, deleteShot }) {
  return h(
    "section",
    { className: "result-strip", "aria-label": "촬영 결과" },
    h("div", { className: "strip-head" }, h("strong", null, "Shots"), h("span", { id: "shotStatus" }, `${captures.length}장`)),
    h(
      "div",
      { id: "shots", className: "shots" },
      captures.map((shot, index) =>
        h(
          "article",
          { key: shot.id, className: "shot-card" },
          h("img", { className: "shot-thumb", src: shot.src, alt: `촬영 결과 ${index + 1}` }),
          h(
            "div",
            { className: "shot-actions" },
            h("button", { className: "shot-action", type: "button", onClick: () => downloadImage(shot.src, `web-elsa-booth-${index + 1}.png`) }, "저장"),
            h("button", { className: "shot-action danger", type: "button", onClick: () => deleteShot(shot.id) }, "삭제"),
          ),
        ),
      ),
    ),
  );
}

function createRuntimeState() {
  return {
    assets: [],
    selectedAssetId: "snow",
    selectedPresetId: "bounce",
    grayscale: false,
    captures: [],
    particles: [],
    assetScales: {},
    faceTarget: { x: 0.5, y: 0.46 },
    handTarget: { x: 0.5, y: 0.58 },
    openHands: [],
    gestureScaleAnchor: null,
    lastGestureScaleCommitAt: 0,
    onGestureScaleChange: null,
    onGestureScaleCommit: null,
    follow: { x: 0.62, y: 0.46 },
    palmOpen: false,
    fist: false,
    mouthOpen: false,
    lastProcessAt: 0,
    processingModels: false,
    modelsReady: false,
    popupScale: 0,
  };
}

function startBooth({ canvas, onCameraBlocked, runtime, video }) {
  if (!canvas || !video) return () => {};

  const ctx = canvas.getContext("2d");
  let animationFrame = 0;
  let lastFrame = performance.now();
  let hands;
  let faceMesh;
  let stream;
  let disposed = false;

  startCamera(video)
    .then((cameraStream) => {
      stream = cameraStream;
      setupModels();
    })
    .catch(onCameraBlocked);

  function setupModels() {
    if (!window.Hands || !window.FaceMesh) return;

    hands = new window.Hands({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });
    hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.62,
      minTrackingConfidence: 0.55,
    });
    hands.onResults((results) => handleHands(results, runtime));

    faceMesh = new window.FaceMesh({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/face_mesh/${file}`,
    });
    faceMesh.setOptions({
      maxNumFaces: 1,
      refineLandmarks: false,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.55,
    });
    faceMesh.onResults((results) => handleFace(results, runtime));
    runtime.modelsReady = true;
  }

  async function processModels(now) {
    if (runtime.processingModels || !runtime.modelsReady || video.readyState < 2 || now - runtime.lastProcessAt < 90) return;
    runtime.lastProcessAt = now;
    runtime.processingModels = true;
    try {
      await hands.send({ image: video });
      await faceMesh.send({ image: video });
    } catch {
      runtime.modelsReady = false;
    } finally {
      runtime.processingModels = false;
    }
  }

  function draw(now) {
    if (disposed) return;
    const delta = Math.min(48, now - lastFrame);
    lastFrame = now;
    resizeCanvas(canvas);
    processModels(now);

    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (runtime.grayscale) ctx.filter = "grayscale(1) contrast(1.05)";
    drawCamera(ctx, canvas, video);
    ctx.filter = "none";
    drawPreset(ctx, canvas, runtime, now, delta);
    ctx.restore();

    animationFrame = requestAnimationFrame(draw);
  }

  animationFrame = requestAnimationFrame(draw);

  return () => {
    disposed = true;
    cancelAnimationFrame(animationFrame);
    stream?.getTracks().forEach((track) => track.stop());
    hands?.close?.();
    faceMesh?.close?.();
  };
}

async function startCamera(video) {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  return stream;
}

function handleHands(results, runtime) {
  const hands = results.multiHandLandmarks || [];
  if (hands.length === 0) {
    runtime.openHands = [];
    runtime.palmOpen = false;
    runtime.fist = false;
    runtime.gestureScaleAnchor = null;
    return;
  }

  const analyzedHands = hands.map(analyzeHand);
  runtime.handTarget = analyzedHands[0].palm;
  runtime.openHands = analyzedHands.filter((hand) => hand.palmOpen).map((hand) => hand.palm);
  runtime.palmOpen = runtime.openHands.length > 0;
  runtime.fist = analyzedHands.some((hand) => hand.fist);

  updateScaleFromHands(runtime);
}

function handleFace(results, runtime) {
  const [face] = results.multiFaceLandmarks || [];
  if (!face) return;

  const left = face[234];
  const right = face[454];
  const topLip = face[13];
  const bottomLip = face[14];
  const width = Math.max(0.001, Math.abs(right.x - left.x));
  runtime.mouthOpen = Math.abs(bottomLip.y - topLip.y) / width > 0.075;
  runtime.faceTarget = {
    x: (left.x + right.x) / 2,
    y: (face[10].y + face[152].y) / 2,
  };
}

function resizeCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.floor(rect.width * dpr);
  const height = Math.floor(rect.height * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function drawCamera(ctx, canvas, video) {
  if (video.readyState >= 2) {
    const scale = Math.max(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
    const width = video.videoWidth * scale;
    const height = video.videoHeight * scale;
    const x = (canvas.width - width) / 2;
    const y = (canvas.height - height) / 2;
    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, x, y, width, height);
    ctx.restore();
  } else {
    ctx.fillStyle = "#10141c";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f7f8fb";
    ctx.font = `${Math.max(18, canvas.width * 0.025)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText("카메라를 준비하는 중입니다", canvas.width / 2, canvas.height / 2);
  }
}

function drawPreset(ctx, canvas, runtime, now, delta) {
  const asset = runtime.assets.find((item) => item.id === runtime.selectedAssetId);
  if (!asset) return;

  if (runtime.selectedPresetId === "bounce") drawBounce(ctx, canvas, asset, runtime, now);
  if (runtime.selectedPresetId === "follow") drawFollow(ctx, canvas, asset, runtime, delta);
  if (runtime.selectedPresetId === "burst") drawBurst(ctx, canvas, asset, runtime, delta);
  if (runtime.selectedPresetId === "popup") drawPopup(ctx, canvas, asset, runtime, delta);
}

function drawBounce(ctx, canvas, asset, runtime, now) {
  if (!runtime.mouthOpen) return;
  const target = runtime.faceTarget;
  const size = Math.min(canvas.width, canvas.height) * 0.14 * getAssetScale(runtime);
  const x = mirrorX(target.x) * canvas.width;
  const y = (target.y - 0.22) * canvas.height + Math.sin(now / 120) * size * 0.32;
  drawAsset(ctx, asset.image, x, y, size, size, Math.sin(now / 220) * 0.12);
}

function drawFollow(ctx, canvas, asset, runtime, delta) {
  const target = runtime.faceTarget;
  const desiredX = mirrorX(target.x) + 0.16;
  const desiredY = target.y - 0.04;
  const ease = 1 - Math.pow(0.001, delta / 1000);
  runtime.follow.x += (desiredX - runtime.follow.x) * ease;
  runtime.follow.y += (desiredY - runtime.follow.y) * ease;
  const size = Math.min(canvas.width, canvas.height) * 0.12 * getAssetScale(runtime);
  drawAsset(ctx, asset.image, runtime.follow.x * canvas.width, runtime.follow.y * canvas.height, size, size, 0);
}

function drawBurst(ctx, canvas, asset, runtime, delta) {
  const assetScale = getAssetScale(runtime);
  if (runtime.openHands.length > 0 && runtime.particles.length < 120) {
    runtime.openHands.forEach((target) => {
      for (let index = 0; index < 3; index += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.12 + Math.random() * 0.24;
        runtime.particles.push({
          x: mirrorX(target.x) * canvas.width,
          y: target.y * canvas.height,
          vx: Math.cos(angle) * speed * canvas.width,
          vy: Math.sin(angle) * speed * canvas.height,
          life: 700 + Math.random() * 480,
          age: 0,
          spin: (Math.random() - 0.5) * 0.18,
          size: Math.min(canvas.width, canvas.height) * (0.045 + Math.random() * 0.035) * assetScale,
        });
      }
    });
  }

  runtime.particles = runtime.particles.filter((particle) => {
    particle.age += delta;
    particle.x += (particle.vx * delta) / 1000;
    particle.y += (particle.vy * delta) / 1000;
    particle.vy += (canvas.height * 0.04 * delta) / 1000;
    const alpha = Math.max(0, 1 - particle.age / particle.life);
    ctx.globalAlpha = alpha;
    drawAsset(ctx, asset.image, particle.x, particle.y, particle.size, particle.size, particle.age * particle.spin * 0.01);
    ctx.globalAlpha = 1;
    return alpha > 0;
  });
}

function drawPopup(ctx, canvas, asset, runtime, delta) {
  const destination = runtime.palmOpen ? 1 : 0;
  runtime.popupScale += (destination - runtime.popupScale) * Math.min(1, delta / 120);
  if (runtime.popupScale < 0.02) return;

  const target = runtime.handTarget;
  const size = Math.min(canvas.width, canvas.height) * 0.22 * easeOutBack(runtime.popupScale) * getAssetScale(runtime);
  const x = mirrorX(target.x) * canvas.width;
  const y = (target.y - 0.18) * canvas.height;
  drawAsset(ctx, asset.image, x, y, size, size, 0);
}

function drawAsset(ctx, image, x, y, width, height, rotation) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.drawImage(image, -width / 2, -height / 2, width, height);
  ctx.restore();
}

async function makeFourCutImage(captures) {
  const strip = document.createElement("canvas");
  const stripCtx = strip.getContext("2d");
  const gap = 28;
  const width = 720;
  const height = Math.round((width * 9) / 16);
  strip.width = width + gap * 2;
  strip.height = height * 4 + gap * 5;
  stripCtx.fillStyle = "#f7f8fb";
  stripCtx.fillRect(0, 0, strip.width, strip.height);

  const images = await Promise.all(captures.slice(0, 4).map((capture) => loadImageSource(capture.src || capture)));
  images.forEach((image, index) => {
    stripCtx.drawImage(image, gap, gap + index * (height + gap), width, height);
  });

  return strip.toDataURL("image/png");
}

function downloadImage(src, filename) {
  const link = document.createElement("a");
  link.href = src;
  link.download = filename;
  link.click();
}

async function loadSharedStore() {
  try {
    const response = await fetch("/api/store");
    if (!response.ok) throw new Error("Store request failed");
    const store = await response.json();
    return normalizeStore(store);
  } catch {
    return normalizeStore({});
  }
}

async function saveSharedAsset(asset) {
  await sendSharedChange("/api/assets", {
    method: "POST",
    body: JSON.stringify({ asset }),
  });
}

async function deleteSharedAsset(assetId) {
  await sendSharedChange(`/api/assets/${encodeURIComponent(assetId)}`, {
    method: "DELETE",
  });
}

async function saveSharedCapture(capture) {
  await sendSharedChange("/api/captures", {
    method: "POST",
    body: JSON.stringify({ capture }),
  });
}

async function deleteSharedCapture(captureId) {
  await sendSharedChange(`/api/captures/${encodeURIComponent(captureId)}`, {
    method: "DELETE",
  });
}

async function saveSharedAssetScale(assetId, scale) {
  await sendSharedChange("/api/asset-scale", {
    method: "POST",
    body: JSON.stringify({ assetId, scale }),
  });
}

async function sendSharedChange(url, options) {
  try {
    await fetch(url, {
      headers: { "Content-Type": "application/json" },
      ...options,
    });
  } catch {
    // The UI stays responsive even if a deployment storage write fails.
  }
}

function normalizeStore(store) {
  return {
    hiddenDefaultAssets: Array.isArray(store.hiddenDefaultAssets) ? store.hiddenDefaultAssets : [],
    uploadedAssets: Array.isArray(store.uploadedAssets) ? store.uploadedAssets : [],
    captures: normalizeStoredCaptures(store.captures),
    assetScales: store.assetScales && typeof store.assetScales === "object" ? store.assetScales : {},
  };
}

function normalizeStoredCaptures(captures) {
  if (!Array.isArray(captures)) return [];
  return captures
    .filter((capture) => typeof capture === "string" || capture?.src)
    .map((capture, index) => {
      if (typeof capture === "string") {
        return {
          id: `legacy-shot-${index}`,
          src: capture,
          createdAt: "",
        };
      }
      return capture;
    });
}

function stripRuntimeAsset(asset) {
  return {
    id: asset.id,
    label: asset.label,
    src: asset.src,
    builtIn: false,
  };
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function loadAsset(asset) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ ...asset, image });
    image.src = asset.src;
  });
}

function loadImageSource(src) {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.src = src;
  });
}

function analyzeHand(hand) {
  const palm = averagePoints([hand[0], hand[5], hand[9], hand[13], hand[17]]);
  const extended = [8, 12, 16, 20].filter((tip) => hand[tip].y < hand[tip - 2].y).length;
  const thumbOpen = pointDistance(hand[4], hand[2]) > 0.045;
  const palmWidth = pointDistance(hand[5], hand[17]);
  const palmHeight = pointDistance(hand[0], hand[9]);
  const palmVisible = palmWidth / Math.max(0.001, palmHeight) > 0.38;

  return {
    palm,
    palmOpen: extended >= 3 && palmVisible,
    fist: extended <= 1 && !thumbOpen,
  };
}

function averagePoints(points) {
  return points.reduce(
    (acc, point) => ({ x: acc.x + point.x / points.length, y: acc.y + point.y / points.length }),
    { x: 0, y: 0 },
  );
}

function updateScaleFromHands(runtime) {
  if (runtime.openHands.length !== 2) {
    if (runtime.gestureScaleAnchor) {
      runtime.onGestureScaleCommit?.(getAssetScale(runtime));
      runtime.gestureScaleAnchor = null;
    }
    return;
  }

  const distance = pointDistance(runtime.openHands[0], runtime.openHands[1]);
  if (!runtime.gestureScaleAnchor) {
    runtime.gestureScaleAnchor = {
      distance,
      scale: getAssetScale(runtime),
    };
    return;
  }

  const nextScale = clampScale(runtime.gestureScaleAnchor.scale * (distance / runtime.gestureScaleAnchor.distance));
  runtime.assetScales = {
    ...runtime.assetScales,
    [runtime.selectedAssetId]: nextScale,
  };
  runtime.onGestureScaleChange?.(nextScale);

  const now = performance.now();
  if (now - runtime.lastGestureScaleCommitAt > 600) {
    runtime.lastGestureScaleCommitAt = now;
    runtime.onGestureScaleCommit?.(nextScale);
  }
}

function getAssetScale(runtime) {
  return clampScale(runtime.assetScales[runtime.selectedAssetId] || 1);
}

function clampScale(scale) {
  if (!Number.isFinite(scale)) return 1;
  return Math.min(3, Math.max(0.45, scale));
}

function pointDistance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function mirrorX(x) {
  return 1 - x;
}

function easeOutBack(value) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(value - 1, 3) + c1 * Math.pow(value - 1, 2);
}

function makeAssetSvg(color, shape) {
  const shapes = {
    snow: `<g stroke="${color}" stroke-width="6" stroke-linecap="round"><path d="M64 18v92M24 41l80 46M104 41 24 87"/><path d="m46 29 18 18 18-18M46 99l18-18 18 18"/></g>`,
    heart: `<path fill="${color}" d="M64 111S18 82 18 47c0-17 12-30 28-30 9 0 16 4 18 11 2-7 11-11 20-11 16 0 26 13 26 30 0 35-46 64-46 64Z"/>`,
    star: `<path fill="${color}" d="m64 12 15 34 37 4-28 24 8 36-32-19-32 19 8-36-28-24 37-4 15-34Z"/>`,
    spark: `<g fill="${color}"><path d="M64 8 76 52l44 12-44 12-12 44-12-44L8 64l44-12L64 8Z"/><circle cx="101" cy="28" r="9"/><circle cx="29" cy="101" r="7"/></g>`,
  };
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">${shapes[shape]}</svg>`)}`;
}

createRoot(document.querySelector("#root")).render(h(App));
