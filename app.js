const galleryLoading = document.getElementById("gallery-loading");
const galleryError = document.getElementById("gallery-error");
const galleryGrid = document.getElementById("gallery-grid");
const galleryFilters = document.getElementById("gallery-filters");
const galleryCount = document.getElementById("gallery-count");
const heroArena = document.getElementById("hero-arena");

const modalOverlay = document.getElementById("modal-overlay");
const modal = document.getElementById("modal");
const modalClose = document.getElementById("modal-close");
const modalTitle = document.getElementById("modal-title");
const modalDescription = document.getElementById("modal-description");
const modalRole = document.getElementById("modal-role");
const modalContribution = document.getElementById("modal-contribution");
const modalLinksSection = document.getElementById("modal-links");
const modalLinksList = document.getElementById("modal-links-list");
const modalLightbox = document.getElementById("modal-lightbox");
const yearEl = document.getElementById("year");

let lightboxStep = null;
let projects = [];
let currentProjectId = null;
let activeCategory = "All";

let spaceGameInstance = null;
let spaceGameLoading = false;
let soundEnabled = true;

const desktopGameQuery = window.matchMedia("(min-width: 640px) and (min-height: 550px)");
const hoverTiltQuery = window.matchMedia("(hover: hover) and (pointer: fine)");
const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

yearEl.textContent = String(new Date().getFullYear());

function isSteamUrl(url) {
  return typeof url === "string" && url.includes("steampowered.com");
}

function getLinkIconSvg(type, url) {
  if (type === "x") {
    return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
    </svg>`;
  }
  if (type === "github") {
    return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.7 5.4-5.27 5.69.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"/>
    </svg>`;
  }
  if (type === "playstore") {
    return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M 1.167 1.766 L 1.167 22.234 C 1.168 22.407 1.357 22.514 1.507 22.427 C 1.523 22.418 1.538 22.406 1.552 22.393 L 12.208 12 L 1.552 1.607 C 1.428 1.484 1.218 1.542 1.175 1.71 C 1.17 1.728 1.167 1.746 1.167 1.766 Z"/>
      <path d="M 16.677 7.73 L 3.314 0.367 L 3.306 0.363 C 3.076 0.238 2.857 0.549 3.046 0.73 L 13.52 10.747 L 16.677 7.73 Z"/>
      <path d="M 3.047 23.27 C 2.857 23.451 3.076 23.762 3.307 23.637 L 3.316 23.633 L 16.677 16.27 L 13.52 13.252 L 3.047 23.27 Z"/>
      <path d="M 22.071 10.698 L 18.34 8.643 L 14.831 12 L 18.34 15.355 L 22.071 13.302 C 23.086 12.741 23.086 11.259 22.071 10.698 Z"/>
    </svg>`;
  }
  if (isSteamUrl(url)) {
    return `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2a10 10 0 0 0-9.95 9.04l5.36 2.21a2.84 2.84 0 0 1 1.6-.49l2.4-3.48v-.05a3.78 3.78 0 1 1 3.78 3.78h-.09l-3.43 2.45a2.85 2.85 0 0 1-5.67.57L2.19 14.5A10 10 0 1 0 12 2zm-3.04 16.6-1.22-.5a2.13 2.13 0 0 0 3.92-.93 2.14 2.14 0 0 0-2.14-2.14c-.16 0-.31.02-.46.06l1.26.52a1.57 1.57 0 1 1-1.36 2.99zm6.23-6.85a2.52 2.52 0 1 0 0-5.04 2.52 2.52 0 0 0 0 5.04zm0-.63a1.89 1.89 0 1 1 0-3.78 1.89 1.89 0 0 1 0 3.78z"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="10"/>
    <path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
  </svg>`;
}

function getLinkLabel(type, url) {
  if (type === "github") return "GitHub";
  if (type === "x") return "X / Twitter";
  if (type === "playstore") {
    return typeof url === "string" && url.includes("apkpure.com") ? "APK / Play Store" : "Google Play";
  }
  if (isSteamUrl(url)) return "Steam";
  if (typeof url === "string" && url.includes("viverse.com")) return "Play on VIVERSE";
  return "Live Demo";
}

function renderProjectLinks(project) {
  modalLinksList.innerHTML = "";
  const items = (project.links || []).map((item) => ({ type: item.type, href: item.url }));
  if (!items.length) {
    modalLinksSection.hidden = true;
    return;
  }

  modalLinksSection.hidden = false;
  items.forEach((item, index) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.className = index === 0 ? "modal__link modal__link--primary" : "modal__link";
    a.href = item.href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";

    const iconWrap = document.createElement("span");
    iconWrap.className = "modal__link-icon";
    iconWrap.innerHTML = getLinkIconSvg(item.type, item.href);

    const text = document.createElement("span");
    text.textContent = `${getLinkLabel(item.type, item.href)} ↗`;

    a.append(iconWrap, text);
    li.appendChild(a);
    modalLinksList.appendChild(li);
  });
}

function setModalState(open, projectId = null) {
  modalOverlay.dataset.state = open ? "open" : "closed";
  modalOverlay.classList.toggle("hidden", !open);
  document.body.classList.toggle("modal-open", open);

  if (!open) {
    stopModalMedia();
    lightboxStep = null;
    modalLightbox.innerHTML = "";
    modalLightbox.hidden = true;
    currentProjectId = null;
    if (window.location.search || window.location.hash) {
      history.replaceState(null, "", window.location.pathname);
    }
    return;
  }

  currentProjectId = projectId;
}

function stopModalMedia() {
  modalLightbox.querySelectorAll("video").forEach((v) => {
    v.pause();
    v.removeAttribute("src");
    v.load();
  });
  modalLightbox.querySelectorAll("iframe.modal-lightbox__iframe").forEach((el) => {
    el.src = "about:blank";
  });
}

function getYouTubeVideoId(url) {
  try {
    const u = new URL(url);
    return u.searchParams.get("v");
  } catch (_) {
    return null;
  }
}

function mountLazyImage(wrapper, { src }) {
  const skeleton = document.createElement("div");
  skeleton.className = "media-block__skeleton";
  wrapper.appendChild(skeleton);

  const img = document.createElement("img");
  img.className = "media-block__img";
  img.decoding = "async";
  img.loading = "eager";

  img.onload = () => {
    skeleton.remove();
    wrapper.classList.remove("media-block--loading");
  };
  img.onerror = () => {
    skeleton.remove();
    wrapper.classList.remove("media-block--loading");
    img.style.minHeight = "120px";
    img.style.objectFit = "contain";
  };

  wrapper.appendChild(img);
  requestAnimationFrame(() => {
    img.src = src;
  });
}

function mountLazyVideo(wrapper, { src, autoplay = false }) {
  const skeleton = document.createElement("div");
  skeleton.className = "media-block__skeleton";
  wrapper.appendChild(skeleton);

  const video = document.createElement("video");
  video.className = "media-block__video";
  video.controls = true;
  video.playsInline = true;
  video.preload = autoplay ? "auto" : "none";
  video.setAttribute("controlsList", "nodownload");
  if (autoplay) {
    video.autoplay = true;
    video.muted = false;
  }

  const clearSkeleton = () => {
    skeleton.remove();
    wrapper.classList.remove("media-block--loading");
  };

  video.addEventListener(
    "loadeddata",
    () => {
      clearSkeleton();
      if (autoplay) {
        video.play().catch(() => {});
      }
    },
    { once: true }
  );
  video.addEventListener(
    "error",
    () => {
      clearSkeleton();
      video.replaceWith(
        Object.assign(document.createElement("p"), {
          className: "modal__body",
          textContent: "Video could not be loaded."
        })
      );
    },
    { once: true }
  );

  wrapper.appendChild(video);

  requestAnimationFrame(() => {
    video.src = src;
    video.load();
  });
}

function mountYouTubeEmbed(wrapper, url, { autoplay = false } = {}) {
  const skeleton = document.createElement("div");
  skeleton.className = "media-block__skeleton";
  wrapper.appendChild(skeleton);

  const id = getYouTubeVideoId(url);
  const clearSkeleton = () => {
    skeleton.remove();
    wrapper.classList.remove("media-block--loading");
  };

  if (!id) {
    clearSkeleton();
    wrapper.appendChild(
      Object.assign(document.createElement("p"), {
        className: "modal__body",
        textContent: "Could not read this YouTube link."
      })
    );
    return;
  }

  const params = new URLSearchParams({
    playsinline: "1",
    rel: "0"
  });
  if (autoplay) {
    params.set("autoplay", "1");
    params.set("mute", "0");
  }

  const iframe = document.createElement("iframe");
  iframe.className = "modal-lightbox__iframe";
  iframe.width = "100%";
  iframe.height = "100%";
  iframe.title = "YouTube video player";
  iframe.setAttribute("allowfullscreen", "");
  iframe.setAttribute(
    "allow",
    "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
  );

  iframe.addEventListener("load", clearSkeleton, { once: true });
  wrapper.appendChild(iframe);

  // Set src after layout so YouTube initializes against the real 16:9 stage size
  const embedUrl = `https://www.youtube-nocookie.com/embed/${id}?${params.toString()}`;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!iframe.isConnected) return;
      iframe.src = embedUrl;
    });
  });
}

function populateModalLightbox(project) {
  lightboxStep = null;
  modalLightbox.innerHTML = "";

  const items = (project.media || []).filter(
    (m) => (m.type === "image" && m.src) || (m.type === "video" && m.src)
  );

  if (items.length === 0) {
    modalLightbox.hidden = true;
    return;
  }

  modalLightbox.hidden = false;

  const stageOuter = document.createElement("div");
  stageOuter.className = "modal-lightbox__stage-outer";

  const stage = document.createElement("div");
  stage.className = "modal-lightbox__stage";

  const thumbs = document.createElement("div");
  thumbs.className = "modal-lightbox__thumbs";
  thumbs.setAttribute("role", "tablist");

  let current = 0;

  function pauseStageMedia() {
    stage.querySelectorAll("video").forEach((v) => {
      v.pause();
      v.removeAttribute("src");
      v.load();
    });
    stage.querySelectorAll("iframe.modal-lightbox__iframe").forEach((el) => {
      el.src = "about:blank";
    });
  }

  function updateThumbSelection(index) {
    thumbs.querySelectorAll(".modal-lightbox__thumb").forEach((btn, i) => {
      btn.classList.toggle("modal-lightbox__thumb--active", i === index);
    });
  }

  function select(index, { fromOpen = false } = {}) {
    if (index < 0 || index >= items.length) return;
    pauseStageMedia();
    current = index;
    updateThumbSelection(index);

    const item = items[index];
    const shouldAutoplay = Boolean(fromOpen) && index === 0 && item.type === "video";

    stage.innerHTML = "";
    const inner = document.createElement("div");
    inner.className = "modal-lightbox__stage-inner media-block media-block--loading";

    if (item.type === "image") {
      mountLazyImage(inner, { src: item.src });
    } else if (getYouTubeVideoId(item.src)) {
      mountYouTubeEmbed(inner, item.src, { autoplay: shouldAutoplay });
    } else {
      mountLazyVideo(inner, { src: item.src, autoplay: shouldAutoplay });
    }
    stage.appendChild(inner);
  }

  items.forEach((item, i) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "modal-lightbox__thumb";
    btn.setAttribute("role", "tab");

    if (item.type === "image") {
      const img = document.createElement("img");
      img.src = item.src;
      img.loading = "lazy";
      img.decoding = "async";
      img.alt = `${project.title} preview ${i + 1}`;
      btn.appendChild(img);
    } else {
      const wrap = document.createElement("span");
      wrap.className = "modal-lightbox__thumb-video";
      wrap.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
      btn.appendChild(wrap);
    }

    btn.addEventListener("click", () => select(i));
    thumbs.appendChild(btn);
  });

  if (items.length <= 1) {
    thumbs.hidden = true;
  }

  // Touch swipe navigation for mobile/tablet
  let touchStartX = 0;
  let touchStartY = 0;
  stage.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 1) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    },
    { passive: true }
  );
  stage.addEventListener(
    "touchend",
    (e) => {
      if (items.length <= 1 || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        select((current + (dx < 0 ? 1 : -1) + items.length) % items.length, {});
      }
    },
    { passive: true }
  );

  stageOuter.append(stage);
  modalLightbox.append(stageOuter, thumbs);

  lightboxStep = (delta) => {
    if (items.length <= 1) return;
    const n = items.length;
    select((current + delta + n) % n, {});
  };

  select(0, { fromOpen: true });
}

function openProject(project, { syncHistory = true } = {}) {
  modalTitle.textContent = project.title;
  modalDescription.innerHTML = project.longDescription;

  if (project.myRole) {
    modalContribution.hidden = false;
    modalRole.innerHTML = project.myRole;
  } else {
    modalContribution.hidden = true;
    modalRole.innerHTML = "";
  }

  renderProjectLinks(project);
  // Open modal first so media embeds measure a visible 16:9 stage
  setModalState(true, project.id);
  populateModalLightbox(project);

  if (!syncHistory) return;
  const nextUrl = `${window.location.pathname}#${project.id}`;
  if (window.location.hash !== `#${project.id}`) {
    history.pushState(null, "", nextUrl);
  }
}

function syncModalWithLocation() {
  const projectId = window.location.hash.replace(/^#/, "") || "";

  if (!projectId) {
    if (modalOverlay.dataset.state === "open") {
      setModalState(false);
    }
    return;
  }

  if (modalOverlay.dataset.state === "open" && currentProjectId === projectId) {
    return;
  }
  const project = projects.find((p) => p.id === projectId);
  if (project) {
    openProject(project, { syncHistory: false });
  }
}

function attachCardTilt(card) {
  if (!hoverTiltQuery.matches || reducedMotionQuery.matches) return;

  card.addEventListener("pointermove", (e) => {
    const rect = card.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(1, rect.width);
    const py = (e.clientY - rect.top) / Math.max(1, rect.height);
    const rx = (0.5 - py) * 7.5;
    const ry = (px - 0.5) * 8.5;
    card.style.transform = `perspective(800px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-3px)`;
    card.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
    card.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
  });

  card.addEventListener("pointerleave", () => {
    card.style.transform = "";
  });
}

function renderFilterBar() {
  if (!galleryFilters) return;
  const seen = new Set();
  const discovered = [];
  projects.forEach((p) => {
    if (p.category && !seen.has(p.category)) {
      seen.add(p.category);
      discovered.push(p.category);
    }
  });

  // Keep preferred order with "3D & Real-Time" always at the end
  const preferredOrder = ["XR / VR", "Web3", "Games", "3D & Real-Time"];
  const middle = discovered.filter(
    (cat) => !preferredOrder.includes(cat) && cat !== "3D & Real-Time"
  );
  const ordered = [
    ...preferredOrder.filter((cat) => cat !== "3D & Real-Time" && seen.has(cat)),
    ...middle,
    ...(seen.has("3D & Real-Time") ? ["3D & Real-Time"] : [])
  ];
  const categories = ["All", ...ordered];

  galleryFilters.innerHTML = "";
  categories.forEach((cat) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.setAttribute("role", "tab");
    const active = activeCategory === cat;
    btn.setAttribute("aria-selected", String(active));
    btn.className = active ? "filter-pill filter-pill--active" : "filter-pill";
    btn.textContent = cat;
    btn.addEventListener("click", () => {
      if (activeCategory === cat) return;
      activeCategory = cat;
      renderFilterBar();
      renderGalleryCards();
    });
    galleryFilters.appendChild(btn);
  });
}

function renderGalleryCards() {
  const filtered =
    activeCategory === "All"
      ? projects
      : projects.filter((p) => p.category === activeCategory);

  galleryGrid.innerHTML = "";

  filtered.forEach((project, idx) => {
    const isFeatured = activeCategory === "All" && idx < 2;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = isFeatured ? "card card--featured" : "card";

    const thumbWrap = document.createElement("div");
    thumbWrap.className = "card__thumb-wrap";

    const img = document.createElement("img");
    img.className = "card__thumb";
    img.loading = isFeatured ? "eager" : "lazy";
    img.decoding = "async";
    img.src = project.thumbnail || "";
    img.alt = project.title;

    thumbWrap.appendChild(img);

    if (isFeatured) {
      const badge = document.createElement("span");
      badge.className = "card__latest-badge";
      badge.textContent = "Latest";
      thumbWrap.appendChild(badge);
    }

    const body = document.createElement("div");
    body.className = "card__body";

    const header = document.createElement("div");
    header.className = "card__header";

    const title = document.createElement("h2");
    title.className = "card__title";
    title.textContent = project.title;
    header.appendChild(title);

    if (project.category) {
      const cat = document.createElement("span");
      cat.className = "card__cat";
      cat.textContent = project.category;
      header.appendChild(cat);
    }

    const desc = document.createElement("p");
    desc.className = "card__desc";
    desc.textContent = project.shortDescription || "";

    body.append(header, desc);

    const tags = Array.isArray(project.tags) ? project.tags : [];
    const maxTags = isFeatured ? 3 : 2;
    if (tags.length) {
      const tagsRow = document.createElement("div");
      tagsRow.className = "card__tags";
      tags.slice(0, maxTags).forEach((t) => {
        const tag = document.createElement("span");
        tag.className = "card__tag";
        tag.textContent = t;
        tagsRow.appendChild(tag);
      });
      body.appendChild(tagsRow);
    }

    btn.append(thumbWrap, body);
    btn.addEventListener("click", () => openProject(project));
    attachCardTilt(btn);
    galleryGrid.appendChild(btn);
  });

  if (galleryCount) {
    galleryCount.textContent =
      activeCategory === "All"
        ? `${filtered.length} projects`
        : `${filtered.length} of ${projects.length} projects`;
  }
}

function renderGallery(projectsData) {
  projects = projectsData;
  renderFilterBar();
  renderGalleryCards();
  galleryLoading.classList.add("hidden");
  galleryGrid.hidden = false;
}

async function syncSpaceGame() {
  if (!heroArena) return;
  const shouldRun = desktopGameQuery.matches && !reducedMotionQuery.matches;

  if (!shouldRun) {
    if (spaceGameInstance) {
      spaceGameInstance.destroy();
      spaceGameInstance = null;
    }
    heroArena.classList.remove("hero-arena--game-active");
    return;
  }

  if (spaceGameInstance || spaceGameLoading) return;
  spaceGameLoading = true;
  try {
    const mod = await import("./space-game.js");
    // Re-check after async import in case viewport or preference changed
    if (!desktopGameQuery.matches || reducedMotionQuery.matches) {
      heroArena.classList.remove("hero-arena--game-active");
      return;
    }
    heroArena.classList.add("hero-arena--game-active");
    spaceGameInstance = mod.mountSpaceGame(heroArena, {
      initialSoundEnabled: soundEnabled,
      onSoundChange: (nextVal) => {
        soundEnabled = nextVal;
      }
    });
  } catch (err) {
    heroArena.classList.remove("hero-arena--game-active");
  } finally {
    spaceGameLoading = false;
  }
}

async function loadProjects() {
  try {
    const res = await fetch("projects.json", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const projectsData = Array.isArray(data.projects) ? data.projects : [];
    if (projectsData.length === 0) {
      galleryLoading.textContent = "No projects configured yet.";
      return;
    }
    renderGallery(projectsData);
    syncModalWithLocation();
  } catch (e) {
    galleryLoading.classList.add("hidden");
    galleryError.classList.remove("hidden");
    galleryError.textContent = "Could not load projects from 'projects.json'";
  }
}

modalClose.addEventListener("click", () => setModalState(false));

modalOverlay.addEventListener("click", (e) => {
  if (e.target === modalOverlay) setModalState(false);
});

modal.addEventListener("click", (e) => {
  e.stopPropagation();
});

document.addEventListener("keydown", (e) => {
  if (modalOverlay.dataset.state !== "open") return;
  if (e.key === "Escape") {
    e.preventDefault();
    setModalState(false);
    return;
  }
  if (lightboxStep && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    e.preventDefault();
    lightboxStep(e.key === "ArrowLeft" ? -1 : 1);
  }
});

window.addEventListener("popstate", syncModalWithLocation);
desktopGameQuery.addEventListener("change", syncSpaceGame);
reducedMotionQuery.addEventListener("change", syncSpaceGame);

loadProjects();
syncSpaceGame();
