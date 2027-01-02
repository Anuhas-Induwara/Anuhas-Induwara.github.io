
    (() => {
      "use strict";

      // Config
      const GOOGLE_CLIENT_ID = "813779089426-o9534k11ol8e512g0sj1nrm1vvbv85dd.apps.googleusercontent.com";
      const STORAGE_SESSION_KEY = "reelvault_sb_session_v1";
      const STORAGE_LOCAL_DB_KEY = "reelvault_local_db_v2";
      const CACHE_TTL = 600000; // 10 minutes
      const PAGE_SIZE = 24;

      const $ = (id) => document.getElementById(id);

      // DOM References
      const brandHomeLink = $("brandHomeLink");
      const brandLogoImg = $("brandLogoImg");
      const navLinks = document.querySelectorAll(".nav-link");
      const navSavedCount = $("navSavedCount");
      const heroTitle = $("heroTitle");
      const heroSubtitle = $("heroSubtitle");
      const filmCount = $("filmCount");
      const filmCountLabel = $("filmCountLabel");
      const spotlightSection = $("spotlightSection");
      const spotlightTrack = $("spotlightTrack");
      const featuredBanner = $("featured");
      const shelvesContainer = $("shelves");

      const searchInput = $("searchInput");
      const filterSection = $("filterSection");
      const genreFilter = $("genreFilter");
      const yearFilter = $("yearFilter");
      const qualityFilter = $("qualityFilter");
      const resetBtn = $("resetBtn");
      const emptyResetBtn = $("emptyResetBtn");
      const retryBtn = $("retryBtn");

      const loadingState = $("loadingState");
      const errorState = $("errorState");
      const errorTitle = $("errorTitle");
      const errorMessage = $("errorMessage");
      const emptyState = $("emptyState");
      const emptyTitle = $("emptyTitle");
      const emptyDesc = $("emptyDesc");
      const filmGrid = $("filmGrid");
      const otherSection = $("otherSection");
      const otherGrid = $("otherGrid");
      const recentSection = $("recentSection");
      const recentGrid = $("recentGrid");
      const recentClear = $("recentClear");

      const playerModal = $("playerModal");
      const playerModalTitle = $("playerModalTitle");
      const playerModalMeta = $("playerModalMeta");
      const playerFullBtn = $("playerFullBtn");
      const playerCloseBtn = $("playerCloseBtn");
      const playerStage = $("playerStage");
      const playerQualityBar = $("playerQualityBar");

      const authGuestActions = $("authGuestActions");
      const openSignInBtn = $("openSignInBtn");
      const openJoinBtn = $("openJoinBtn");
      const userMenuWrap = $("userMenuWrap");
      const userMenuTrigger = $("userMenuTrigger");
      const userAvatar = $("userAvatar");
      const userDisplayName = $("userDisplayName");
      const userDropdown = $("userDropdown");
      const dropdownName = $("dropdownName");
      const dropdownEmail = $("dropdownEmail");
      const dropdownWatchlistBtn = $("dropdownWatchlistBtn");
      const dropdownAdminDbBtn = $("dropdownAdminDbBtn");
      const dropdownSignOutBtn = $("dropdownSignOutBtn");

      const authModal = $("authModal");
      const authCloseBtn = $("authCloseBtn");
      const authTabs = document.querySelectorAll(".auth-tab");
      const authForm = $("authForm");
      const authEmail = $("authEmail");
      const authPassword = $("authPassword");
      const authError = $("authError");
      const authSubmitBtn = $("authSubmitBtn");

      const dbModal = $("dbModal");
      const dbCloseBtn = $("dbCloseBtn");
      const adminUsersBox = $("adminUsersBox");
      const csvFileInput = $("csvFileInput");
      const dbAddFilmBtn = $("dbAddFilmBtn");
      const dbSyncSheetBtn = $("dbSyncSheetBtn");
      const dbSyncStatus = $("dbSyncStatus");
      const dbExportCsvBtn = $("dbExportCsvBtn");
      const dbClearAllBtn = $("dbClearAllBtn");
      const dbCountLabel = $("dbCountLabel");
      const dbEditForm = $("dbEditForm");
      const dbEditOrigLink = $("dbEditOrigLink");
      const dbEditTitle = $("dbEditTitle");
      const dbEditLink = $("dbEditLink");
      const dbEditYear = $("dbEditYear");
      const dbEditGenre = $("dbEditGenre");
      const dbEditQuality = $("dbEditQuality");
      const dbCancelEditBtn = $("dbCancelEditBtn");
      const dbTableFilter = $("dbTableFilter");
      const dbTableBody = $("dbTableBody");
      const toastStack = $("toastStack");

      // App State
      let currentUser = null;
      let allFilms = [];
      let topLinks = [];
      let topKeys = [];
      let topPicked = false;
      let homeFilms = [];
      let activeView = "all";
      let watchlistLinks = new Set();
      let authMode = "signin";
      let filtersManuallyOpen = false;
      let searchTimer = null;
      let searchSeq = 0;
      let serverHits = { query: "", links: new Set(), order: [], offset: 0, total: 0 };
      let currentFilteredFilms = [];
      let currentPage = 1;
      let pageKey = "";
      let pageLoading = false;
      let visibleDbLimit = 100;
      let lastOtherKey = "";
      let lastFocusedEl = null;

      // Player State
      let stopMedia = null;
      let activeArtPlayer = null;
      let openSeq = 0;
      const scriptsCache = {};
      const linkCache = new Map();
      const apiCache = new Map();

      // Utility Helpers
      const linkOf = (f) => String((f && f.link) || "").trim();
      const isAdmin = () => Boolean(currentUser && currentUser.admin);
      const isHiddenLink = (link) => /^rv:(youtube|drive|other):/i.test(String(link || "").trim());

      function memoize(fn) {
        const seen = new Map();
        return (value) => {
          let out = seen.get(value);
          if (out === undefined) {
            out = fn(value);
            if (seen.size > 50000) seen.clear();
            seen.set(value, out);
          }
          return out;
        };
      }

      function clearApiCaches() {
        apiCache.clear();
        linkCache.clear();
        try {
          Object.keys(sessionStorage)
            .filter((k) => k.startsWith("rv2:"))
            .forEach((k) => sessionStorage.removeItem(k));
        } catch {}
      }

      function cloneData(obj) {
        return typeof structuredClone === "function" ? structuredClone(obj) : JSON.parse(JSON.stringify(obj));
      }

      // Supabase is the only backend.
      async function cachedFetch(url, opt = {}) {
        const method = opt.method || "GET";
        const films = /\/rest\/v1\/(movies|tv_shows|cartoons|short_films|site_lists)\?/.test(url);
        if (method !== "GET" && !/increment_item_views|is_admin|\/auth\//.test(url)) {
          Object.keys(sessionStorage).filter((k) => k.startsWith("q:")).forEach((k) => sessionStorage.removeItem(k));
        }
        if (method !== "GET" || !films) return fetch(url, opt);
        try {
          const hit = JSON.parse(sessionStorage.getItem("q:" + url));
          if (hit && Date.now() - hit.at < 120000) return new Response(hit.body, { headers: { "Content-Type": "application/json" } });
        } catch {}
        const res = await fetch(url, opt);
        if (res.ok) {
          const body = await res.clone().text();
          try { sessionStorage.setItem("q:" + url, JSON.stringify({ at: Date.now(), body })); } catch {}
        }
        return res;
      }
      const sb = supabase.createClient("https://rbbndjhosjerunyhoqef.supabase.co", "sb_publishable_g_hjeH3DknJJE-_3jiM5ZQ_tHk67_oQ", { global: { fetch: cachedFetch } });
      const SB_TABLES = ["movies", "tv_shows", "cartoons", "short_films"];
      const SB_CATS = {
        film: ["movies"], short_film_or_clip: ["short_films"],
        drive_tv: ["tv_shows", false], yt_tv: ["tv_shows", true],
        drive_cartoon: ["cartoons", false], yt_cartoon: ["cartoons", true]
      };
      const known = new Map();
      const ok = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

      function toFilm(r, table) {
        const q = {};
        for (const k of ["480p", "720p", "1080p"]) if (r["link_" + k]) q[k] = r["link_" + k];
        (Array.isArray(r.extra_links) ? r.extra_links : []).forEach((x, i) => {
          q["Player " + (i + 2) + (x.quality ? " " + x.quality : "")] = x.link;
        });
        const names = Object.keys(q);
        if (names.length && !Object.values(q).includes(r.link)) { names.unshift("Original"); q.Original = r.link; }
        known.set(r.link, { table, q });
        return {
          series: table === "tv_shows" || table === "cartoons", season: r.season || "", episode: r.episode || "",
          title: r.title, link: r.link, year: r.year || "", category: r.genre || "",
          quality: r.quality || "", thumb: r.thumb || "", banner: r.banner || "", added: r.added || r.created_at,
          views: r.views, hearts: r.hearts, qualities: names.length > 1 ? names : undefined
        };
      }
      async function from(table, build) {
        return ok(await build(sb.from(table).select("*"))).map((r) => toFilm(r, table));
      }
      const everywhere = async (build) => (await Promise.all(SB_TABLES.map((t) => from(t, build)))).flat();
      async function byLinks(links) {
        if (!links.length) return [];
        const got = await everywhere((q) => q.in("link", links));
        return links.map((l) => got.find((f) => f.link === l)).filter(Boolean);
      }
      const listLinks = async (name) =>
        ok(await sb.from("site_lists").select("films").eq("name", name).maybeSingle())?.films?.map((x) => (typeof x === "string" ? x : x.link)) || []; // strings have a built-in .link, so check the type

      async function account() {
        const { session } = ok(await sb.auth.getSession());
        if (!session) throw new Error("Please log in again.");
        const u = session.user;
        return {
          token: session.access_token,
          name: u.user_metadata?.name || String(u.email).split("@")[0],
          admin: (await sb.rpc("is_admin")).data === true
        };
      }

      function tableFor(f) {
        const t = (f.title + " " + f.genre).toLowerCase();
        if (/cartoon|animation|anime/.test(t)) return "cartoons";
        if (/season|episode|\bs\d+e\d+|\bep\s*\d+|teledrama|series/.test(t)) return "tv_shows";
        return /short\s*film|trailer|\bclip\b/.test(t) ? "short_films" : "movies";
      }

      // Change rows that hold this link, in whichever table they are.
      async function updateLink(link, changes) {
        let count = 0;
        for (const t of SB_TABLES) count += ok(await sb.from(t).update(changes).eq("link", link).select("id")).length;
        if (!count) throw new Error("Film not found, or you are not signed in as admin.");
      }

      const actions = {
        async episodes(p) {
          const start = String(p.show).replace(/[%_\\]/g, "\\$&") + "%";
          const films = (await Promise.all(["tv_shows", "cartoons"].map((t) =>
            from(t, (q) => q.ilike("title", start).limit(1000))))).flat();
          return { films };
        },
        async latest() {
          return { films: await everywhere((q) => q.order("id", { ascending: false }).limit(24)) };
        },
        async search(p) {
          if (p.category) {
            const [table, youtube] = SB_CATS[p.category] || [];
            if (!table) return { films: [], total: 0 };
            const offset = p.offset || 0;
            const films = await from(table, (q) => {
              if (youtube === true) q = q.ilike("media_type", "youtube");
              if (youtube === false) q = q.or("media_type.is.null,media_type.not.ilike.youtube");
              return q.order("id", { ascending: false }).range(offset, offset + 47);
            });
            return { films, total: offset + films.length + (films.length === 48 ? 48 : 0) };
          }
          const words = String(p.query || "").replace(/[*%,()"\\]/g, " ").trim();
          if (!words || p.offset) return { films: [], total: p.offset || 0 };
          const films = await everywhere((q) =>
            q.or(["title", "genre", "year"].map((c) => c + ".ilike.*" + words + "*").join(",")).limit(100));
          return { films, total: films.length };
        },
        async top() {
          const [ten, home] = await Promise.all([listLinks("top10"), listLinks("home")]);
          const all = await byLinks([...new Set([...ten, ...home])]);
          const pick = (links) => links.map((l) => all.find((f) => f.link === l)).filter(Boolean);
          let films = pick(ten);
          const picked = films.length > 0; // a saved list counts even with fewer than 10
          if (!picked) {
            films = (await everywhere((q) => q.gt("views", 0).order("views", { ascending: false }).limit(10)))
              .sort((a, b) => b.views - a.views).slice(0, 10);
          }
          return { films, picked, home: pick(home) };
        },
        async setTop(p) {
          const films = p.films.map((f) => f.link);
          ok(await sb.from("site_lists").upsert({ name: p.list === "home" ? "home" : "top10", films }));
          return { saved: true };
        },
        async play(p) {
          return { link: known.get(p.link)?.q[p.quality] || p.link };
        },
        async view(p) {
          const hit = known.get(p.link);
          if (hit) await sb.rpc("increment_item_views", { item_table: hit.table, item_url: p.link });
          return {};
        },
        async heart(p) {
          return { hearted: ok(await sb.rpc("toggle_heart", { item_url: p.link })) };
        },
        async wishlist() {
          await account();
          const list = ok(await sb.from("watchlist").select("item_link").order("id", { ascending: false }));
          return { films: await byLinks(list.map((x) => x.item_link)) };
        },
        async login(p) {
          ok(await sb.auth.signInWithPassword({ email: p.username, password: p.password }));
          return account();
        },
        async register(p) {
          const data = ok(await sb.auth.signUp({ email: p.username, password: p.password }));
          if (!data.session) throw new Error("Check your email to confirm your account, then sign in.");
          return account();
        },
        async google(p) {
          ok(await sb.auth.signInWithIdToken({ provider: "google", token: p.credential }));
          return account();
        },
        async logout() {
          await sb.auth.signOut();
          return {};
        },
        async users() {
          return { users: ok(await sb.rpc("list_members")) };
        },
        async editFilm(p) {
          const changes = {};
          if (p.title) changes.title = p.title;
          if (p.thumb !== undefined) changes.thumb = p.thumb;
          if (p.banner !== undefined) changes.banner = p.banner;
          if (p.views !== undefined && p.views !== "") changes.views = Math.max(0, Number(p.views) || 0);
          await updateLink(p.link, changes);
          return { edited: true };
        },
        async uploadThumb(p) {
          const blob = await (await fetch(p.image)).blob();
          const name = crypto.randomUUID() + ".jpg";
          ok(await sb.storage.from("thumbs").upload(name, blob, { contentType: "image/jpeg" }));
          return { url: sb.storage.from("thumbs").getPublicUrl(name).data.publicUrl };
        },
        async remove(p) {
          let count = 0;
          for (const t of SB_TABLES) {
            for (const r of ok(await sb.from(t).select("id").eq("link", p.link))) {
              ok(await sb.rpc("admin_remove", { item_table: t, item_id: r.id }));
              count++;
            }
          }
          if (!count) throw new Error("Film not found.");
          return { removed: true };
        },
        async save(p) {
          const total = { saved: 0, duplicates: 0 };
          for (let i = 0; i < p.items.length; i += 100) {
            const items = p.items.slice(i, i + 100).map((f) => ({ ...f, quality: f.quality === "HD" ? "" : f.quality, table: tableFor(f) }));
            const out = ok(await sb.rpc("save_films", { items }));
            total.saved += out.saved + out.players;
            total.duplicates += out.duplicates;
          }
          return total;
        }
      };

      async function apiCall(payload) {
        const data = await actions[payload.action || "save"](payload);
        return { success: true, ...data };
      }

      // editFilm already updates the database.
      const renameInSupabase = async () => 1;

      function showToast(message) {
        const toast = document.createElement("div");
        toast.className = "toast";
        toast.textContent = message;
        toastStack.appendChild(toast);
        setTimeout(() => {
          toast.style.opacity = "0";
          toast.style.transition = "opacity 0.25s ease";
          setTimeout(() => toast.remove(), 260);
        }, 3000);
      }

      function syncBodyScroll() {
        const anyOpen = [playerModal, authModal, dbModal].some((m) => m.classList.contains("is-open"));
        document.body.style.overflow = anyOpen ? "hidden" : "";
      }

      function openModalEl(modal) {
        lastFocusedEl = document.activeElement;
        modal.classList.add("is-open");
        modal.setAttribute("aria-hidden", "false");
        syncBodyScroll();
      }

      function closeModalEl(modal) {
        if (!modal.classList.contains("is-open")) return;
        if (modal.contains(document.activeElement) && document.activeElement.blur) {
          document.activeElement.blur();
        }
        modal.classList.remove("is-open");
        modal.setAttribute("aria-hidden", "true");
        syncBodyScroll();
        if (lastFocusedEl && lastFocusedEl.isConnected && typeof lastFocusedEl.focus === "function") {
          lastFocusedEl.focus();
          lastFocusedEl = null;
        }
      }

      // Theme Toggle
      (() => {
        const btn = $("themeBtn");
        const root = document.documentElement;
        const paint = () => {
          const dark = root.dataset.theme === "dark";
          btn.textContent = dark ? "\u2600\uFE0F" : "\uD83C\uDF19";
          btn.title = dark ? "Switch to light mode" : "Switch to dark mode";
          btn.setAttribute("aria-label", btn.title);
        };
        btn.addEventListener("click", () => {
          root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
          try { localStorage.setItem("rv-theme", root.dataset.theme); } catch {}
          paint();
        });
        paint();
      })();

      // Logo Fallback
      brandLogoImg.addEventListener("error", () => {
        const svgNS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNS, "svg");
        svg.setAttribute("viewBox", "0 0 48 48");
        svg.setAttribute("width", "32");
        svg.setAttribute("height", "32");
        const rect = document.createElementNS(svgNS, "rect");
        rect.setAttribute("x", "10"); rect.setAttribute("y", "14");
        rect.setAttribute("width", "28"); rect.setAttribute("height", "20");
        rect.setAttribute("rx", "4"); rect.setAttribute("fill", "#27234d");
        rect.setAttribute("stroke", "#c084fc"); rect.setAttribute("stroke-width", "2");
        const play = document.createElementNS(svgNS, "polygon");
        play.setAttribute("points", "20,18 32,24 20,30");
        play.setAttribute("fill", "#fff");
        svg.appendChild(rect);
        svg.appendChild(play);
        brandLogoImg.replaceWith(svg);
      });

      // Link Parsing & Search Normalization
      // signed or expiring links must never be changed
      const SIGNED = /[?&](x-amz-[\w-]+|x-goog-[\w-]+|signature|sig|token|expires|hmac|hash|key|policy|st|e)=/i;
      const MEDIA_EXT = "(mp4|m4v|webm|mkv|mov|avi|ogv|mp3|m4a|aac|ogg|wav|flac|m3u8|mpd|ts)";

      const parseFilmLink = memoize((rawLink) => {
        const link = typeof rawLink === "string" ? rawLink.trim() : "";
        const hiddenMatch = link.match(/^rv:(youtube|drive|other):/i);
        if (hiddenMatch) {
          return { type: hiddenMatch[1].toLowerCase(), hidden: true, embedUrl: null, posterUrl: null, label: "" };
        }
        const yt = link.match(/(?:youtube\.com\/(?:watch\?.*?v=|embed\/|shorts\/|live\/|v\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
        if (yt && yt[1]) {
          return {
            type: "youtube",
            embedUrl: "https://www.youtube.com/embed/" + encodeURIComponent(yt[1]) + "?autoplay=1&rel=0",
            posterUrl: "https://img.youtube.com/vi/" + encodeURIComponent(yt[1]) + "/mqdefault.jpg",
            label: "YouTube"
          };
        }
        const dr =
          link.match(/(?:drive|docs)\.google\.com\/(?:a\/[^/]+\/)?(?:file\/(?:u\/\d+\/)?d\/|(?:open|uc)\?(?:[^#]*&)?id=)([A-Za-z0-9_-]+)/) ||
          link.match(/drive\.usercontent\.google\.com\/\S*?[?&]id=([A-Za-z0-9_-]+)/);
        if (dr && dr[1]) {
          return {
            type: "drive",
            embedUrl: "https://drive.google.com/file/d/" + encodeURIComponent(dr[1]) + "/preview" + ((link.match(/[?&](resourcekey=[\w-]+)/) || [])[1] ? "?" + link.match(/[?&](resourcekey=[\w-]+)/)[1] : ""),
            posterUrl: "https://drive.google.com/thumbnail?id=" + encodeURIComponent(dr[1]) + "&sz=w640",
            label: "Google Drive"
          };
        }
        const folder = link.match(/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?(?:mobile\/)?folders\/|(?:embedded)?folderview\?id=)([A-Za-z0-9_-]+)/);
        if (folder) {
          return { type: "embed", embedUrl: "https://drive.google.com/embeddedfolderview?id=" + folder[1] + "#grid", posterUrl: null, label: "Drive folder" };
        }
        const plain = { embedUrl: null, posterUrl: null };
        const sites = [
          [/youtube\.com\/playlist\?(?:.*&)?list=([\w-]+)/i, (m) => "https://www.youtube.com/embed/videoseries?list=" + m[1], "YouTube"],
          [/^https?:\/\/(?:www\.)?streamable\.com\/(?:e\/)?(\w+)/i, (m) => "https://streamable.com/e/" + m[1], "Streamable"],
          [/^https?:\/\/(?:www\.)?archive\.org\/details\/([^/?#]+)/i, (m) => "https://archive.org/embed/" + m[1], "Internet Archive"],
          [/^https?:\/\/(?:[\w-]+\.)?(?:facebook\.com\/.*(?:videos|watch|reel)|fb\.watch\/)/i, () => "https://www.facebook.com/plugins/video.php?autoplay=true&href=" + encodeURIComponent(link), "Facebook"],
          [/^https?:\/\/(?:www\.)?tiktok\.com\/.*\/video\/(\d+)/i, (m) => "https://www.tiktok.com/embed/v2/" + m[1], "TikTok"],
          [/^https?:\/\/(?:www\.)?ok\.ru\/video\/(\d+)/i, (m) => "https://ok.ru/videoembed/" + m[1], "OK.ru"],
          [/^https?:\/\/mega\.nz\/file\/(.+)/i, (m) => "https://mega.nz/embed/" + m[1], "MEGA"]
        ];
        for (const [pattern, embed, label] of sites) {
          const found = link.match(pattern);
          if (found) return { ...plain, type: "site", embedUrl: embed(found), label };
        }
        if (/^https?:\/\/(?:www\.)?dropbox\.com\//i.test(link)) {
          const file = new URL(link);
          file.searchParams.delete("dl");
          file.searchParams.set("raw", "1");
          return { ...plain, type: /\.(mp3|m4a|wav)$/i.test(file.pathname) ? "audio" : "video", url: file.href, label: "Dropbox" };
        }
        const pd = link.match(/^https?:\/\/pixeldrain\.com\/u\/(\w+)/i);
        if (pd) return { ...plain, type: "video", url: "https://pixeldrain.com/api/file/" + pd[1], label: "Pixeldrain" };
        const vm = link.match(/^https?:\/\/(?:www\.|player\.)?vimeo\.com\/(?:video\/)?(\d+)/i);
        if (vm) {
          return { ...plain, type: "vimeo", embedUrl: "https://player.vimeo.com/video/" + vm[1] + "?autoplay=1", label: "Vimeo" };
        }
        const dm = link.match(/^https?:\/\/(?:www\.)?(?:dailymotion\.com\/(?:embed\/)?video\/|dai\.ly\/)([A-Za-z0-9]+)/i);
        if (dm) {
          return { ...plain, type: "dailymotion", embedUrl: "https://www.dailymotion.com/embed/video/" + dm[1] + "?autoplay=1", label: "Dailymotion" };
        }
        if (!/^https?:\/\//i.test(link)) {
          return { ...plain, type: "invalid", label: "Unavailable" };
        }
        const [noHash] = link.split("#");
        const [path, ...rest] = noHash.split("?");
        const query = rest.join("?");
        const inPath = (path.match(new RegExp("\\." + MEDIA_EXT + "/?$", "i")) || [])[1];
        const inQuery = (query.match(new RegExp("\\." + MEDIA_EXT + "(?=$|&)", "i")) || [])[1];
        if (/\/(dl|download)\.php$/i.test(path) && /(^|&)token=/i.test(query)) {
          return { ...plain, type: "video", url: link, guess: true, label: "Video" };
        }
        const isPage = /\.(html?|php|aspx?)$/i.test(path);
        if (!inPath && isPage && !inQuery) {
          const playing = SIGNED.test(noHash) || /[?&]play=/i.test(noHash) ? link
            : noHash + (query ? "&" : "?") + "play=true" + link.slice(noHash.length);
          return { ...plain, type: "external", url: link, embedUrl: playing, label: "Web page" };
        }
        const ext = (inPath || inQuery || "").toLowerCase();
        const type =
          ext === "m3u8" ? "hls" :
          ext === "mpd" ? "dash" :
          /^(mp3|m4a|aac|ogg|wav|flac)$/.test(ext) ? "audio" : "video";
        // guess: it might be a page (no file ending, or a script that names a media file)
        return { ...plain, type, url: link, guess: !inPath && (!inQuery || isPage), label: ext ? ext.toUpperCase() : "Video" };
      });

      const normalizeSearchText = memoize((str) =>
        String(str || "")
          .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .replace(/\bdr\.?\b/g, "doctor")
          .replace(/\bmr\.?\b/g, "mister")
          .replace(/\bmrs\.?\b/g, "missus")
          .replace(/\bst\.?\b/g, "saint")
          .replace(/\b(episode|episod|ep|e)\s*0*(\d+)\b/g, "episode $2")
          .replace(/\b(season|seasn|s)\s*0*(\d+)\b/g, "season $2")
          .replace(/\b(part|pt)\s*0*(\d+)\b/g, "part $2")
          .replace(/\bii\b/g, "2")
          .replace(/\biii\b/g, "3")
          .replace(/\biv\b/g, "4")
          .replace(/\bvi\b/g, "6")
          .replace(/\bvii\b/g, "7")
          .replace(/\bviii\b/g, "8")
          .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
          .replace(/\s+/g, " ")
          .trim()
      );

      function editDistance(a, b) {
        const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
        for (let j = 1; j <= b.length; j++) dp[0][j] = j;
        for (let i = 1; i <= a.length; i++) {
          for (let j = 1; j <= b.length; j++) {
            dp[i][j] = Math.min(
              dp[i - 1][j] + 1,
              dp[i][j - 1] + 1,
              dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
            );
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
              dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
            }
          }
        }
        return dp[a.length][b.length];
      }

      function tokenScore(q, words) {
        if (words.includes(q)) return 3;
        if (/^\d+$/.test(q)) return 0;
        if (words.some((w) => w.startsWith(q) || (q.length >= 3 && w.includes(q)))) return 2;
        const max = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0;
        return max && words.some((w) => Math.abs(w.length - q.length) <= max && editDistance(q, w) <= max) ? 1 : 0;
      }

      function getSearchScore(film, rawQuery) {
        const q = normalizeSearchText(rawQuery);
        if (!q) return 1;
        const title = normalizeSearchText(film.title);
        if (title === q) return 100;
        if (title.startsWith(q)) return 90;
        if ((" " + title).includes(" " + q)) return 80;
        const compact = q.replace(/ /g, "");
        if (compact.length >= 3 && title.replace(/ /g, "").includes(compact)) return 75;
        const words = normalizeSearchText([film.title, film.category || film.genre, film.year].filter(Boolean).join(" ")).split(" ");
        const scores = q.split(" ").map((t) => tokenScore(t, words));
        if (scores.includes(0)) return 0;
        return 40 + (10 * scores.reduce((a, b) => a + b, 0)) / scores.length;
      }

      const matchesSmartSearch = (film, rawQuery) => getSearchScore(film, rawQuery) > 0;

      function getAddedTimestamp(v) {
        if (v === null || v === undefined || v === "") return 0;
        const t = Date.parse(String(v));
        return Number.isNaN(t) ? 0 : t;
      }

      function popularity(f) {
        return (Number(f.views) || 0) + 3 * (Number(f.hearts) || 0);
      }

      // Smart Deduplication (prevents duplicates when adding thumbnails or mixing hidden/real links)
      function sourceBucket(link) {
        const t = parseFilmLink(link).type;
        if (t === "youtube" || t === "drive") return t;
        return "media";
      }

      // ---- TV series: which show, season and episode a title belongs to ----
      function episodeInfo(f) {
        if (!f || !f.series) return null;
        const title = String(f.title || "");
        const m = title.match(/(?<![a-z])(?:s(\d{1,2})[\s._-]*e(\d{1,4})|season[\s._-]*(\d{1,2})[\s._-]*(?:episode|ep|e)[\s._-]*(\d{1,4})|(?:episode|ep|e)[\s._-]*(\d{1,4}))(?![a-z0-9])/i);
        const episode = parseInt(f.episode, 10) || (m ? Number(m[2] || m[4] || m[5]) : 0);
        if (!episode) return null;
        const season = parseInt(f.season, 10) || (m ? Number(m[1] || m[3] || 1) : 1);
        const show = (m ? title.slice(0, m.index) : title).replace(/[\s\-|:._(\[]+$/, "").trim();
        return show ? { show, season, episode } : null;
      }

      // One entry for each show (a folder); other films stay as they are
      function groupShows(films) {
        const shows = new Map();
        const out = [];
        films.forEach((film) => {
          const info = episodeInfo(film);
          if (!info) return out.push({ film });
          const key = info.show.toLowerCase();
          if (!shows.has(key)) {
            const folder = { show: info.show, episodes: [] };
            shows.set(key, folder);
            out.push(folder);
          }
          shows.get(key).episodes.push(film);
        });
        return out;
      }

      const entryCard = (entry) => (entry.film ? createFilmCard(entry.film) : createShowCard(entry));

      function createShowCard(folder) {
        const first = folder.episodes[0];
        const card = document.createElement("article");
        card.className = "film-card show-card";
        card.dataset.show = folder.show.toLowerCase();
        const button = Object.assign(document.createElement("button"), { type: "button", className: "card-action-link" });
        button.addEventListener("click", () => openShow(folder));
        const posterWrap = document.createElement("div");
        posterWrap.className = "poster-wrap";
        const poster = first.thumb || parseFilmLink(first.link).posterUrl;
        if (poster) {
          const img = Object.assign(document.createElement("img"), { className: "poster-img", src: poster, alt: folder.show, loading: "lazy", referrerPolicy: "no-referrer" });
          img.addEventListener("error", () => img.replaceWith(createPlaceholderPoster(folder.show)));
          posterWrap.append(img);
        } else {
          posterWrap.append(createPlaceholderPoster(folder.show));
        }
        posterWrap.append(Object.assign(document.createElement("span"), { className: "show-badge", textContent: "\uD83D\uDCC1 Episodes" }));
        const body = document.createElement("div");
        body.className = "card-body";
        const meta = Object.assign(document.createElement("div"), { className: "card-meta" });
        meta.append(Object.assign(document.createElement("span"), { textContent: "TV series" }));
        body.append(Object.assign(document.createElement("div"), { className: "card-title", textContent: folder.show }), meta);
        button.append(posterWrap, body);
        card.append(button);
        return card;
      }

      // The folder window: every episode of one show
      async function openShow(folder) {
        const back = document.createElement("div");
        back.className = "show-back";
        back.innerHTML = '<div class="show-box" role="dialog" aria-modal="true"><header><h2></h2><button type="button" class="show-close" aria-label="Close">\u2715</button></header><div class="show-list"></div></div>';
        back.querySelector("h2").textContent = folder.show;
        const list = back.querySelector(".show-list");
        const onKey = (e) => { if (e.key === "Escape") close(); };
        const close = () => {
          back.remove();
          document.removeEventListener("keydown", onKey);
          document.body.style.overflow = "";
        };
        back.addEventListener("click", (e) => { if (e.target === back) close(); });
        back.querySelector(".show-close").addEventListener("click", close);
        document.addEventListener("keydown", onKey);
        document.body.style.overflow = "hidden";
        document.body.append(back);

        const draw = (films) => {
          const seasons = new Map();
          uniqueFilms(films).forEach((film) => {
            const info = episodeInfo(film);
            if (!info || info.show.toLowerCase() !== folder.show.toLowerCase()) return;
            if (!seasons.has(info.season)) seasons.set(info.season, []);
            seasons.get(info.season).push({ film, n: info.episode });
          });
          list.textContent = "";
          [...seasons.keys()].sort((a, b) => a - b).forEach((season) => {
            const grid = Object.assign(document.createElement("div"), { className: "show-grid" });
            seasons.get(season).sort((a, b) => a.n - b.n).forEach(({ film, n }) => {
              const b = Object.assign(document.createElement("button"), { type: "button", textContent: "E" + n, title: film.title });
              b.addEventListener("click", () => {
                const info = parseFilmLink(linkOf(film));
                if (info.type === "external") return window.open(info.embedUrl, "_blank", "noopener");
                close();
                openPlayerModal(film, info);
              });
              grid.append(b);
            });
            list.append(Object.assign(document.createElement("h3"), { textContent: "Season " + season }), grid);
          });
        };
        draw(folder.episodes);
        try {
          const { films } = await apiCall({ action: "episodes", show: folder.show });
          if (back.isConnected) draw(folder.episodes.concat(films));
        } catch {
          showToast("Could not load all episodes.");
        }
      }

      function filmDedupKey(f) {
        const name = String(f.title || "")
          .toLowerCase()
          .replace(/\.(mp4|mkv|avi|mov|webm|m4v)\b|\b(360|480|540|720|1080|2160)\s*[pi]\b|\b(full\s*hd|fhd|uhd|hd|sd|4k)\b/g, " ")
          .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
          .trim();
        const real = /\p{L}{2}/u.test(name.replace(/\b(episode|ep|part|video|untitled)\b/g, ""));
        if (!real) return "link:" + linkOf(f);
        const ep = episodeInfo(f);
        return [name, String(f.year || "").trim(), sourceBucket(f.link), ep ? ep.season + "x" + ep.episode : ""].join("|");
      }

      function mergeFilmPair(a, b) {
        const admin = isAdmin();
        const aLink = linkOf(a);
        const bLink = linkOf(b);
        const score = (f, lnk) =>
          (watchlistLinks.has(lnk) ? 200 : 0) +
          (f.thumb ? 50 : 0) +
          (admin ? (isHiddenLink(lnk) ? 0 : 40) : (isHiddenLink(lnk) ? 20 : 0)) +
          (f.mediaCategory ? 15 : 0) +
          (Array.isArray(f.qualities) ? f.qualities.length * 5 : 0) +
          (Number(f.views) > 0 ? 5 : 0);

        const primary = score(b, bLink) >= score(a, aLink) ? b : a;
        const secondary = primary === b ? a : b;
        const merged = Object.assign({}, secondary, primary);

        if (!merged.thumb && secondary.thumb) merged.thumb = secondary.thumb;
        if (!merged.banner && secondary.banner) merged.banner = secondary.banner;
        if (!merged.mediaCategory && secondary.mediaCategory) merged.mediaCategory = secondary.mediaCategory;
        if (!merged.category && secondary.category) merged.category = secondary.category;
        if (!merged.genre && secondary.genre) merged.genre = secondary.genre;
        if (!merged.year && secondary.year) merged.year = secondary.year;
        if (!merged.quality && secondary.quality) merged.quality = secondary.quality;
        if (Number(secondary.views || 0) > Number(merged.views || 0)) merged.views = secondary.views;
        if (Number(secondary.hearts || 0) > Number(merged.hearts || 0)) merged.hearts = secondary.hearts;
        if (Array.isArray(secondary.qualities) || Array.isArray(primary.qualities)) {
          const qs = [...new Set([...(secondary.qualities || []), ...(primary.qualities || [])])];
          if (qs.length) merged.qualities = qs;
        }
        return merged;
      }

      function uniqueFilms(list) {
        const byKey = new Map();
        for (const f of list) {
          if (!f) continue;
          const key = filmDedupKey(f);
          const existing = byKey.get(key);
          byKey.set(key, existing ? mergeFilmPair(existing, f) : f);
        }
        return [...byKey.values()];
      }

      function syncBookmarkButtons() {
        document.querySelectorAll(".bookmark-btn[data-link]").forEach((btn) => {
          const saved = watchlistLinks.has(btn.dataset.link);
          btn.classList.toggle("is-saved", saved);
          btn.setAttribute("aria-label", saved ? "Remove from watchlist" : "Add to watchlist");
          updateBookmarkSvg(btn, saved);
        });
      }

      // Auth & User Mode Handling
      function updateNavSavedCount() {
        const count = watchlistLinks.size;
        navSavedCount.hidden = !(currentUser && count > 0);
        navSavedCount.textContent = String(count);
      }

      function closeUserDropdown() {
        userDropdown.classList.remove("is-open");
        userMenuTrigger.setAttribute("aria-expanded", "false");
      }

      function syncViewerMode(reloadingSession = false) {
        const mode = isAdmin() ? "admin" : "viewer";
        let prev = null;
        try { prev = localStorage.getItem("rv-mode"); } catch {}
        if (prev === mode) return;
        try { localStorage.setItem("rv-mode", mode); } catch {}
        if (prev !== null && reloadingSession) {
          clearApiCaches();
          try { localStorage.removeItem(STORAGE_LOCAL_DB_KEY); } catch {}
          allFilms = [];
          homeFilms = [];
          topLinks = [];
          topKeys = [];
          syncDatabaseOnLoad();
        }
      }

      function renderAuthUI(modeChanged = false) {
        if (currentUser) {
          authGuestActions.hidden = true;
          userMenuWrap.hidden = false;
          userAvatar.textContent = (currentUser.name || "U").trim().charAt(0).toUpperCase();
          userDisplayName.textContent = currentUser.name;
          dropdownName.textContent = currentUser.name;
          dropdownEmail.textContent = currentUser.admin ? "Admin" : "Member";
          dropdownAdminDbBtn.hidden = !currentUser.admin;
        } else {
          authGuestActions.hidden = false;
          userMenuWrap.hidden = true;
          dropdownAdminDbBtn.hidden = true;
          closeUserDropdown();
        }
        updateNavSavedCount();
        syncBookmarkButtons();
        syncViewerMode(modeChanged);
      }

      function setAuthMode(mode) {
        authMode = mode;
        authTabs.forEach((tab) => {
          const active = tab.dataset.authTab === mode;
          tab.classList.toggle("is-active", active);
          tab.setAttribute("aria-selected", String(active));
        });
        authSubmitBtn.textContent = mode === "signup" ? "Create Free Account" : "Sign In Free";
        authPassword.setAttribute("autocomplete", mode === "signup" ? "new-password" : "current-password");
        authError.hidden = true;
      }

      let googleReady = false;
      function showGoogleButton() {
        if (googleReady || !GOOGLE_CLIENT_ID || !window.google || !window.google.accounts) return false;
        google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleGoogleSignIn });
        $("googleSection").hidden = false;
        google.accounts.id.renderButton($("googleBtn"), {
          theme: "filled_black", size: "large", shape: "pill", text: "continue_with", width: 280
        });
        googleReady = true;
        return true;
      }

      const gsiScript = $("gsiScript");
      if (gsiScript) {
        gsiScript.addEventListener("load", () => {
          if (authModal.classList.contains("is-open")) showGoogleButton();
        });
      }

      async function handleGoogleSignIn(response) {
        authError.hidden = true;
        try {
          const data = await apiCall({ action: "google", credential: response.credential });
          currentUser = { token: data.token, name: data.name, admin: Boolean(data.admin) };
          try { localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(currentUser)); } catch {}
          renderAuthUI(true);
          closeAuthModal();
          refreshWishlistFromServer();
          showToast("Welcome, " + currentUser.name + "!");
        } catch (err) {
          authError.textContent = /not enabled/i.test(err.message) ? "Google sign-in is not set up yet. Please use email for now." : err.message || "Google sign-in failed.";
          authError.hidden = false;
        }
      }

      function openAuthModal(mode = "signin") {
        showGoogleButton();
        setAuthMode(mode);
        openModalEl(authModal);
        authEmail.focus();
      }

      function closeAuthModal() {
        closeModalEl(authModal);
        authError.hidden = true;
      }

      function restoreSession() {
        try {
          const raw = localStorage.getItem(STORAGE_SESSION_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.token && parsed.token !== "local-admin") {
              currentUser = parsed;
            } else {
              localStorage.removeItem(STORAGE_SESSION_KEY);
            }
          }
        } catch {
          currentUser = null;
        }
        renderAuthUI(false);
      }

      async function refreshWishlistFromServer() {
        if (!currentUser || !currentUser.token) return;
        try {
          const data = await apiCall({ action: "wishlist", token: currentUser.token });
          const films = Array.isArray(data.films) ? data.films : [];
          watchlistLinks = new Set(films.map((f) => linkOf(f)));
          updateNavSavedCount();
          syncBookmarkButtons();
          if (films.length) mergeFilms(films);
        } catch (err) {
          if (String(err.message).toLowerCase().includes("log in")) {
            try { localStorage.removeItem(STORAGE_SESSION_KEY); } catch {}
            currentUser = null;
            watchlistLinks.clear();
            renderAuthUI(true);
          }
        }
      }

      // View & Filter Helpers
      function setViewState(state) {
        loadingState.hidden = state !== "loading";
        errorState.hidden = state !== "error";
        emptyState.hidden = state !== "empty";
        filmGrid.hidden = state !== "grid";
      }

      function isAtHome() {
        return (
          activeView === "all" &&
          !searchInput.value.trim() &&
          !genreFilter.value &&
          !yearFilter.value &&
          !qualityFilter.value
        );
      }

      function updateHomeBlocksVisibility() {
        const home = isAtHome();
        shelvesContainer.hidden = !home;
        featuredBanner.hidden = !home || !featuredBanner.childElementCount;
        filterSection.hidden = home && !filtersManuallyOpen;
        const filterBtn = $("catFilterToggle");
        if (filterBtn) filterBtn.setAttribute("aria-expanded", String(!filterSection.hidden));
      }

      function populateSelect(selectEl, defaultLabel, values, sortDesc = false) {
        while (selectEl.firstChild) selectEl.removeChild(selectEl.firstChild);
        const def = document.createElement("option");
        def.value = "";
        def.textContent = defaultLabel;
        selectEl.appendChild(def);
        Array.from(values)
          .sort((a, b) => sortDesc ? b.localeCompare(a, undefined, { numeric: true }) : a.localeCompare(b, undefined, { numeric: true }))
          .forEach((v) => {
            const opt = document.createElement("option");
            opt.value = v;
            opt.textContent = v;
            selectEl.appendChild(opt);
          });
      }

      function populateFilters(films) {
        const genres = new Set(), years = new Set(), qualities = new Set();
        films.forEach((f) => {
          const c = f.category || f.genre;
          if (c && !/^https?:/i.test(String(c))) genres.add(String(c).trim());
          if (f.year !== undefined && f.year !== null && String(f.year).trim() !== "") years.add(String(f.year).trim());
          if (f.quality) qualities.add(String(f.quality).trim());
        });
        populateSelect(genreFilter, "All Genres", genres, false);
        populateSelect(yearFilter, "All Years", years, true);
        populateSelect(qualityFilter, "All Qualities", qualities, false);
      }

      // Card Building
      function createPlaceholderPoster(title) {
        const wrap = document.createElement("div");
        wrap.className = "poster-placeholder";
        const text = document.createElement("div");
        text.className = "placeholder-title";
        text.textContent = (String(title || "").match(/[\p{L}\p{N}]/u) || ["?"])[0].toUpperCase();
        text.setAttribute("aria-hidden", "true");
        const hue = 190 + [...String(title || "")].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 105, 0);
        wrap.style.background = `linear-gradient(145deg, hsl(${hue} 65% 46%), hsl(${hue + 25} 60% 22%))`;
        wrap.appendChild(text);
        return wrap;
      }

      function updateBookmarkSvg(btnEl, isSaved) {
        while (btnEl.firstChild) btnEl.removeChild(btnEl.firstChild);
        const svgNS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("fill", isSaved ? "currentColor" : "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "2");
        const path = document.createElementNS(svgNS, "path");
        path.setAttribute("d", "m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z");
        svg.appendChild(path);
        btnEl.appendChild(svg);
      }

      async function toggleWatchlist(film) {
        if (!currentUser || !currentUser.token) {
          showToast("Sign in free to save films to My Watchlist.");
          openAuthModal("signin");
          return;
        }
        const link = linkOf(film);
        const title = film.title ? String(film.title) : "Film";
        try {
          const res = await apiCall({ action: "heart", token: currentUser.token, link });
          if (res.hearted) watchlistLinks.add(link);
          else watchlistLinks.delete(link);
          updateNavSavedCount();
          syncBookmarkButtons();
          showToast((res.hearted ? "Saved to" : "Removed from") + " Watchlist: " + title);
          if (activeView === "mylist") applyFilters();
        } catch (err) {
          showToast(err.message || "Could not update watchlist.");
        }
      }

      // posters fade in when they have downloaded (load events do not bubble, so listen on the way down)
      document.addEventListener("load", (e) => {
        if (e.target.classList?.contains("poster-img")) e.target.classList.add("is-loaded");
      }, true);

      // Apple TV style: the poster leans a little towards the mouse
      if (matchMedia("(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)").matches) {
        document.addEventListener("pointermove", (e) => {
          const wrap = e.target.closest?.(".film-card")?.querySelector(".poster-wrap");
          if (!wrap) return;
          const r = wrap.getBoundingClientRect();
          wrap.style.setProperty("--ry", (((e.clientX - r.left) / r.width - 0.5) * 8).toFixed(2) + "deg");
          wrap.style.setProperty("--rx", ((0.5 - (e.clientY - r.top) / r.height) * 8).toFixed(2) + "deg");
        }, { passive: true });
      }

      function createFilmCard(film, rankNumber = null) {
        const title = film.title ? String(film.title) : "Untitled Film";
        const year = film.year !== undefined && film.year !== null ? String(film.year).trim() : "";
        const genre = (film.category || film.genre) ? String(film.category || film.genre).trim() : "";
        const quality = film.quality ? String(film.quality).trim() : "";
        const link = linkOf(film);
        const sourceInfo = parseFilmLink(link);
        const isExternal = sourceInfo.type === "external";
        const isInvalid = sourceInfo.type === "invalid";
        const isSaved = watchlistLinks.has(link);

        const card = document.createElement("article");
        card.className = "film-card";

        const bm = document.createElement("button");
        bm.type = "button";
        bm.className = "bookmark-btn" + (isSaved ? " is-saved" : "");
        bm.dataset.link = link;
        bm.setAttribute("aria-label", isSaved ? "Remove from watchlist" : "Add to watchlist");
        updateBookmarkSvg(bm, isSaved);
        bm.addEventListener("click", (e) => {
          e.stopPropagation();
          e.preventDefault();
          toggleWatchlist(film);
        });
        card.appendChild(bm);

        const actionEl = isExternal ? document.createElement("a") : document.createElement("button");
        actionEl.className = "card-action-link";
        if (isExternal) {
          actionEl.href = sourceInfo.embedUrl;
          actionEl.target = "_blank";
          actionEl.rel = "noopener noreferrer";
        } else {
          actionEl.type = "button";
          actionEl.addEventListener("click", () => {
            if (isInvalid) {
              showToast("This film does not have a valid playable link.");
              return;
            }
            openPlayerModal(film, sourceInfo);
          });
        }

        const posterWrap = document.createElement("div");
        posterWrap.className = "poster-wrap";
        const poster = film.thumb || sourceInfo.posterUrl;
        if (poster) {
          const img = document.createElement("img");
          img.className = "poster-img";
          img.src = poster;
          img.alt = title;
          img.loading = "lazy";
          img.decoding = "async";
          img.referrerPolicy = "no-referrer";
          img.addEventListener("error", () => img.replaceWith(createPlaceholderPoster(title)));
          posterWrap.append(img);
        } else {
          posterWrap.appendChild(createPlaceholderPoster(title));
        }

        const overlay = document.createElement("div");
        overlay.className = "poster-overlay";
        const orb = document.createElement("div");
        orb.className = "play-orb" + (isExternal ? " is-external" : "");
        const svgNS = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        if (isExternal) {
          const p = document.createElementNS(svgNS, "path");
          p.setAttribute("d", "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6");
          const l = document.createElementNS(svgNS, "line");
          l.setAttribute("x1", "10"); l.setAttribute("y1", "14"); l.setAttribute("x2", "21"); l.setAttribute("y2", "3");
          svg.appendChild(p);
          svg.appendChild(l);
        } else {
          const p = document.createElementNS(svgNS, "path");
          p.setAttribute("d", "M8 5v14l11-7z");
          svg.appendChild(p);
        }
        orb.appendChild(svg);
        overlay.appendChild(orb);
        posterWrap.appendChild(overlay);

        if (quality) {
          const qb = document.createElement("span");
          qb.className = "quality-badge";
          qb.textContent = quality;
          posterWrap.appendChild(qb);
        }

        if (rankNumber !== null) {
          const rank = document.createElement("span");
          rank.className = "top-rank";
          rank.textContent = String(rankNumber);
          posterWrap.appendChild(rank);
        }

        const body = document.createElement("div");
        body.className = "card-body";
        const tEl = document.createElement("h3");
        tEl.className = "card-title";
        tEl.textContent = title;
        const meta = document.createElement("div");
        meta.className = "card-meta";
        if (year) {
          const yEl = document.createElement("span");
          yEl.textContent = year;
          meta.appendChild(yEl);
        }
        if (year && genre && !/^https?:/i.test(genre)) {
          const dot = document.createElement("span");
          dot.className = "meta-dot";
          meta.appendChild(dot);
        }
        if (genre && !/^https?:/i.test(genre)) {
          const gEl = document.createElement("span");
          gEl.className = "genre-pill";
          gEl.textContent = genre;
          meta.appendChild(gEl);
        }
        const ep = episodeInfo(film);
        if (ep) meta.prepend(Object.assign(document.createElement("span"), { className: "genre-pill", textContent: "S" + ep.season + " E" + ep.episode }));
        body.appendChild(tEl);
        body.appendChild(meta);
        actionEl.appendChild(posterWrap);
        actionEl.appendChild(body);
        card.appendChild(actionEl);
        return card;
      }

      // Spotlight (Top 10) & Featured Banner: a new film every 5 seconds
      let featuredKey = "", heroFilms = [], heroAt = 0;
      function showHero() {
        const film = heroFilms[heroAt % heroFilms.length];
        if (!film) return;
        const info = parseFilmLink(film.link);
        const small = info.posterUrl || "";
        const sharp = film.banner || film.thumb ||
          small.replace("/mqdefault.jpg", "/maxresdefault.jpg").replace("sz=w640", "sz=w1920");
        const key = film.link + "|" + sharp;
        if (key === featuredKey) return;
        featuredKey = key;

        const draw = (img) => {
          if (featuredKey !== key) return;
          const box = document.createElement("div");
          const play = Object.assign(document.createElement("button"), { type: "button", className: "btn btn-violet", textContent: "\u25B6 Play now" });
          play.addEventListener("click", () => openPlayerModal(film, info));
          box.append(
            Object.assign(document.createElement("small"), { textContent: "Featured" }),
            Object.assign(document.createElement("h2"), { textContent: film.title || "Untitled Film", className: String(film.title || "").length > 34 ? "long-name" : "" }),
            play);
          const old = [...featuredBanner.children];
          if (img) featuredBanner.append(img);
          featuredBanner.append(box);
          old.filter((n) => n.tagName === "DIV").forEach((n) => { n.classList.add("is-out"); n.inert = true; });
          setTimeout(() => old.forEach((n) => n.remove()), 1700);
          updateHomeBlocksVisibility();
        };
        const load = (src, next) => {
          if (!src) return draw(null);
          const img = Object.assign(new Image(), { className: "hero-img", alt: "", referrerPolicy: "no-referrer" });
          // YouTube answers a missing large poster with a tiny grey picture
          img.onload = () => (img.naturalWidth <= 120 && next ? load(next) : img.decode().catch(() => {}).then(() => draw(img)));
          img.onerror = () => (next ? load(next) : draw(null));
          img.src = src;
        };
        load(sharp, small !== sharp ? small : "");
      }
      // if films never arrive, do not leave the empty poster box there
      setTimeout(() => {
        const skel = featuredBanner.querySelector(".pf-hero-skel");
        if (skel) { skel.remove(); renderSpotlight(); updateHomeBlocksVisibility(); }
      }, 15000);

      function renderFeaturedBanner(films) {
        heroFilms = films;
        if (!films.length) {
          featuredBanner.textContent = "";
          featuredKey = "";
          updateHomeBlocksVisibility();
          return;
        }
        showHero();
      }
      setInterval(() => {
        if (document.hidden || featuredBanner.hidden || featuredBanner.matches(":focus-within") ||
            playerModal.classList.contains("is-open") || heroFilms.length < 2) return;
        heroAt = (heroAt + 1) % heroFilms.length;
        showHero();
      }, 5000);

      function renderSpotlight() {
        if (!allFilms.length && featuredBanner.querySelector(".pf-hero-skel")) return; // still loading
        const rankOf = (f) => {
          let i = topLinks.indexOf(linkOf(f));
          if (i < 0) i = topKeys.indexOf(filmDedupKey(f));
          return i < 0 ? 99 : i;
        };
        const top = uniqueFilms(allFilms)
          .sort((a, b) =>
            rankOf(a) - rankOf(b) ||
            popularity(b) - popularity(a) ||
            getAddedTimestamp(b.added) - getAddedTimestamp(a.added)
          )
          .slice(0, 10);

        $("topBadge").textContent = topPicked
          ? "Our picks"
          : topLinks.length || top.some((f) => popularity(f) > 0)
            ? "Most popular"
            : "Newest";
        $("topHeading").textContent = "Top " + (top.length || 10);
        spotlightSection.hidden = activeView === "mylist" || top.length === 0 || searchInput.value.trim() !== "";
        spotlightTrack.textContent = "";
        top.forEach((film, i) => {
          const card = createFilmCard(film, i + 1);
          card.classList.add("top-card");
          spotlightTrack.appendChild(card);
        });
        renderFeaturedBanner(top);
      }

      // Auto-scrolling Top 10 (resumes properly on touchcancel)
      (() => {
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        let paused = false;
        ["pointerenter", "focusin", "touchstart"].forEach((t) =>
          spotlightTrack.addEventListener(t, () => { paused = true; }, { passive: true })
        );
        ["pointerleave", "focusout", "touchend", "touchcancel"].forEach((t) =>
          spotlightTrack.addEventListener(t, () => { paused = false; })
        );
        setInterval(() => {
          const card = spotlightTrack.firstElementChild;
          if (paused || document.hidden || playerModal.classList.contains("is-open") || spotlightSection.hidden || !card) return;
          const end = spotlightTrack.scrollLeft + spotlightTrack.clientWidth >= spotlightTrack.scrollWidth - 5;
          spotlightTrack.scrollTo({
            left: end ? 0 : spotlightTrack.scrollLeft + card.offsetWidth + 16,
            behavior: "smooth"
          });
        }, 2500);
      })();

      // Main Grid & Pagination
      function updateOtherFilmsSection() {
        const q = searchInput.value.trim();
        if (!q) {
          otherGrid.textContent = "";
          otherSection.hidden = true;
          lastOtherKey = "";
          return;
        }
        const nextKey = q + "|" + currentFilteredFilms.length;
        if (nextKey === lastOtherKey && otherGrid.childElementCount > 0) {
          otherSection.hidden = false;
          return;
        }
        lastOtherKey = nextKey;
        otherGrid.textContent = "";
        const shownKeys = new Set(currentFilteredFilms.map(filmDedupKey));
        const genres = new Set(currentFilteredFilms.slice(0, 20).map((f) => f.category || f.genre).filter(Boolean));
        const rest = uniqueFilms(allFilms).filter((f) => !shownKeys.has(filmDedupKey(f)));
        const same = rest.filter((f) => genres.has(f.category || f.genre));
        const pool = (same.length >= 8 ? same : rest).slice().sort(() => Math.random() - 0.5).slice(0, 8);
        pool.forEach((f) => otherGrid.appendChild(createFilmCard(f)));
        otherSection.hidden = !otherGrid.childElementCount;
      }

      function renderFilms(films) {
        films = uniqueFilms(films);
        currentFilteredFilms = films;
        while (filmGrid.firstChild) filmGrid.removeChild(filmGrid.firstChild);
        filmCount.textContent = String(films.length);
        filmCountLabel.textContent = films.length === 1 ? "film" : "films";

        if (films.length === 0) {
          emptyTitle.textContent = activeView === "mylist"
            ? (currentUser ? "Your watchlist is empty" : "Sign in to view My Watchlist")
            : "No matching films";
          emptyDesc.textContent = allFilms.length === 0
            ? "Type at least 2 characters in the top search bar to load films."
            : "Try adjusting your search or filter selections.";
          setViewState("empty");
          updateOtherFilmsSection();
          updateHomeBlocksVisibility();
          return;
        }

        const frag = document.createDocumentFragment();
        const homeDefault = isAtHome();
        const q = searchInput.value.trim();
        const hits = serverHits;
        const moreOnServer = activeView !== "mylist" && q && hits.query === q && hits.offset < hits.total;
        const filtering = activeView !== "all" || genreFilter.value || yearFilter.value || qualityFilter.value;
        const total = moreOnServer && !filtering ? films.length + (hits.total - hits.offset) : films.length;
        if (moreOnServer) filmCount.textContent = filtering ? films.length + "+" : String(total);

        const pages = homeDefault ? 1 : Math.max(1, Math.ceil(total / PAGE_SIZE));
        currentPage = Math.min(currentPage, pages);
        const start = (currentPage - 1) * PAGE_SIZE;

        let homeSlice = films.slice(0, 10);
        if (homeDefault && homeFilms.length) {
          const byKey = new Map(uniqueFilms(allFilms).map((f) => [filmDedupKey(f), f]));
          homeSlice = uniqueFilms(homeFilms.map((f) => byKey.get(filmDedupKey(f)) || f));
        }

        const slice = homeDefault ? homeSlice : films.slice(start, start + PAGE_SIZE);
        slice.forEach((f) => frag.appendChild(createFilmCard(f)));
        if (!homeDefault && (pages > 1 || moreOnServer)) {
          frag.appendChild(createPager(pages, moreOnServer && filtering));
        }

        filmGrid.appendChild(frag);
        setViewState("grid");
        updateOtherFilmsSection();
        updateHomeBlocksVisibility();
      }

      function createPager(pages, openEnded) {
        const nav = document.createElement("nav");
        nav.className = "pager";
        nav.setAttribute("aria-label", "Result pages");
        const add = (label, page, disabled) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "btn " + (page === currentPage && label === String(page) ? "btn-violet" : "btn-ghost");
          b.textContent = label;
          b.disabled = disabled || pageLoading;
          if (page === currentPage && label === String(page)) b.setAttribute("aria-current", "page");
          b.addEventListener("click", () => goToPage(page));
          nav.appendChild(b);
        };
        add("Previous", currentPage - 1, currentPage === 1);
        let last = 0;
        for (let p = 1; p <= pages; p++) {
          if (p !== 1 && p !== pages && Math.abs(p - currentPage) > 1) continue;
          if (p === pages && p * PAGE_SIZE > currentFilteredFilms.length + 100) {
            nav.appendChild(document.createTextNode("\u2026 of " + pages));
            continue;
          }
          if (p - last > 1) nav.appendChild(document.createTextNode("\u2026"));
          add(String(p), p, false);
          last = p;
        }
        add("Next", currentPage + 1, currentPage >= pages && !openEnded);
        return nav;
      }

      async function goToPage(page) {
        if (pageLoading || page < 1) return;
        const hits = serverHits, seq = searchSeq, key = pageKey;
        const q = searchInput.value.trim();
        const needsMore = () =>
          activeView !== "mylist" && q && hits.query === q &&
          hits.offset < hits.total && currentFilteredFilms.length < page * PAGE_SIZE;

        if (needsMore()) {
          pageLoading = true;
          renderFilms(currentFilteredFilms);
          showToast("Loading page " + page + "...");
          try {
            while (needsMore()) {
              const payload = { action: "search", query: q, offset: hits.offset };
              if (currentUser && currentUser.token) payload.token = currentUser.token;
              const data = await apiCall(payload);
              if (seq !== searchSeq || key !== pageKey) break;
              addHits(hits, data.films);
              hits.offset += data.films.length;
              hits.total = data.films.length ? data.total : hits.offset;
              mergeFilms(data.films);
            }
          } catch (err) {
            showToast(err.message);
          }
          pageLoading = false;
          if (seq !== searchSeq || key !== pageKey) {
            applyFilters();
            return;
          }
        }
        currentPage = Math.max(1, Math.min(page, Math.ceil(currentFilteredFilms.length / PAGE_SIZE)));
        renderFilms(currentFilteredFilms);
        filmGrid.scrollIntoView({ behavior: "smooth", block: "start" });
      }

      function addHits(hits, films) {
        const q = hits.query;
        films.slice().sort((a, b) => getSearchScore(b, q) - getSearchScore(a, q)).forEach((f) => {
          const lnk = linkOf(f);
          if (hits.links.has(lnk)) return;
          hits.links.add(lnk);
          hits.order.push(lnk);
        });
      }

      function applyFilters() {
        const q = searchInput.value.trim();
        const sg = genreFilter.value, sy = yearFilter.value, sq = qualityFilter.value;
        const key = JSON.stringify([activeView, q, sg, sy, sq]);
        if (key !== pageKey) { pageKey = key; currentPage = 1; }

        let filtered = uniqueFilms(allFilms).filter((f) => {
          const y = f.year !== undefined && f.year !== null ? String(f.year).trim() : "";
          const yn = parseInt(y, 10);
          if (activeView === "mylist" && (!currentUser || !watchlistLinks.has(linkOf(f)))) return false;
          if (activeView === "top2026" && y !== "2026") return false;
          if (activeView === "classics" && (Number.isNaN(yn) || yn >= 1980)) return false;
          const g = (f.category || f.genre) ? String(f.category || f.genre).trim() : "";
          const qu = f.quality ? String(f.quality).trim() : "";
          return (
            (!q || matchesSmartSearch(f, q) || (serverHits.query === q && serverHits.links.has(linkOf(f)))) &&
            (!sg || g === sg) &&
            (!sy || y === sy) &&
            (!sq || qu === sq)
          );
        });

        if (q && serverHits.query === q && activeView !== "mylist") {
          const place = new Map(serverHits.order.map((link, i) => [link, i]));
          if (serverHits.offset < serverHits.total) filtered = filtered.filter((f) => place.has(linkOf(f)));
          const at = (f) => place.has(linkOf(f)) ? place.get(linkOf(f)) : place.size;
          filtered.sort((a, b) => at(a) - at(b));
        } else if (q) {
          filtered.sort((a, b) => {
            const scoreDiff = getSearchScore(b, q) - getSearchScore(a, q);
            if (scoreDiff !== 0) return scoreDiff;
            return (parseFilmLink(b.link).type === "drive" ? 1 : 0) - (parseFilmLink(a.link).type === "drive" ? 1 : 0);
          });
        } else {
          filtered.sort((a, b) =>
            (parseFilmLink(b.link).type === "drive" ? 1 : 0) - (parseFilmLink(a.link).type === "drive" ? 1 : 0)
          );
        }

        if (q) {
          filtered = groupShows(filtered).flatMap((entry) => entry.film ? [entry.film] : entry.episodes.sort((a, b) => {
            const x = episodeInfo(a), y = episodeInfo(b);
            return x.season - y.season || x.episode - y.episode;
          }));
        }

        renderFilms(filtered);
        spotlightSection.hidden = Boolean(q) || activeView === "mylist" || !spotlightTrack.childElementCount;
        recentSection.hidden = !recentGrid.childElementCount || Boolean(q) || activeView === "mylist";
      }

      function setActiveNav(view) {
        activeView = view;
        navLinks.forEach((l) => l.classList.toggle("is-active", l.dataset.nav === view));
        if (view === "mylist") {
          heroTitle.textContent = "My Watchlist";
          heroSubtitle.textContent = currentUser ? "Films you saved for later." : "Sign in free to view your watchlist.";
          if (!currentUser) openAuthModal("signin");
          else refreshWishlistFromServer();
        } else if (view === "top2026") {
          heroTitle.textContent = "2026 Releases";
          heroSubtitle.textContent = "Find a film and press play.";
        } else if (view === "classics") {
          heroTitle.textContent = "Free Public-Domain Classics";
          heroSubtitle.textContent = "Find a film and press play.";
        } else {
          heroTitle.innerHTML = "Stream Curated <span>Cinema</span>";
          heroSubtitle.textContent = "Find a film and press play.";
        }
        applyFilters();
      }

      // Recently Watched
      const recentKey = () => "rv-recent2-" + (isAdmin() ? "admin" : "viewer");
      function readRecent() {
        try { return JSON.parse(localStorage.getItem(recentKey())) || []; } catch { return []; }
      }
      function drawRecent() {
        const byKey = new Map(uniqueFilms(allFilms).map((f) => [filmDedupKey(f), f]));
        const films = uniqueFilms(readRecent().map((f) => byKey.get(filmDedupKey(f)) || f));
        recentGrid.textContent = "";
        films.forEach((f) => recentGrid.appendChild(createFilmCard(f)));
        recentSection.hidden = !films.length || Boolean(searchInput.value.trim()) || activeView === "mylist";
      }
      function recordRecent(film) {
        try {
          const list = [film, ...readRecent().filter((f) => filmDedupKey(f) !== filmDedupKey(film))].slice(0, 4);
          localStorage.setItem(recentKey(), JSON.stringify(list));
        } catch {}
        drawRecent();
      }
      recentClear.addEventListener("click", () => {
        try { localStorage.removeItem(recentKey()); } catch {}
        drawRecent();
      });

      // Player & Media Loading
      const loadScript = (src) => scriptsCache[src] || (scriptsCache[src] = new Promise((ok, fail) => {
        const el = Object.assign(document.createElement("script"), { src, onload: ok });
        el.onerror = () => { delete scriptsCache[src]; el.remove(); fail(new Error("Player library did not load.")); };
        document.head.appendChild(el);
      }));

      addEventListener("load", () => setTimeout(() =>
        loadScript("https://cdn.jsdelivr.net/npm/artplayer@5.4.0/dist/artplayer.js").catch(() => {}), 500
      ));

      // Many video hosts refuse a file when another website asks for it, but allow it
      // when no website name is sent (the same as opening the link in a new tab).
      function sendReferrer(send) {
        let meta = document.querySelector('meta[name="referrer"]');
        if (!meta) {
          if (send) return;
          meta = Object.assign(document.createElement("meta"), { name: "referrer" });
          document.head.appendChild(meta);
        }
        meta.content = send ? "strict-origin-when-cross-origin" : "no-referrer";
      }

      function clearPlayer() {
        playerModal.classList.remove("fill");
        sendReferrer(true);
        if (stopMedia) { stopMedia(); stopMedia = null; }
        activeArtPlayer = null;
        const iframe = playerStage.querySelector("iframe");
        if (iframe) iframe.src = "";
        playerStage.textContent = "";
      }

      async function realLink(film, quality) {
        const key = linkOf(film) + "|" + (quality || "");
        const hit = linkCache.get(key);
        if (hit && Date.now() - hit.at < CACHE_TTL) return hit.link;
        const linkPromise = apiCall({ action: "play", link: film.link, quality }).then((data) => data.link);
        linkCache.set(key, { link: linkPromise, at: Date.now() });
        linkPromise.catch(() => linkCache.delete(key));
        return linkPromise;
      }

      function renderPlayerMeta(film, qualityOverride = null) {
        while (playerModalMeta.firstChild) playerModalMeta.removeChild(playerModalMeta.firstChild);
        const parts = [film.year, film.category || film.genre, qualityOverride || film.quality].filter(Boolean).map(String);
        if (isAdmin()) {
          if (film.views !== undefined) parts.push(film.views + " views");
          if (film.hearts !== undefined) parts.push("\u2665 " + film.hearts);
        }
        parts.forEach((p, idx) => {
          if (idx > 0) {
            const dot = document.createElement("span");
            dot.className = "meta-dot";
            playerModalMeta.appendChild(dot);
          }
          const s = document.createElement("span");
          s.textContent = p;
          playerModalMeta.appendChild(s);
        });
      }

      function showLoadingInPlayer(film) {
        clearPlayer();
        playerModalTitle.textContent = film.title || "Untitled Film";
        const spin = document.createElement("div");
        spin.className = "rv-spin";
        playerStage.appendChild(spin);
        openModalEl(playerModal);
      }

      function showPlayerError(message, onRetry, openUrl) {
        clearPlayer();
        const msg = document.createElement("div");
        msg.className = "player-error";
        const text = Object.assign(document.createElement("p"), { textContent: message });
        msg.appendChild(text);
        if (onRetry) {
          const retry = Object.assign(document.createElement("button"), {
            type: "button",
            className: "btn btn-violet",
            textContent: "Try again"
          });
          retry.addEventListener("click", onRetry);
          msg.appendChild(retry);
        }
        if (openUrl && /^https?:/i.test(openUrl)) {
          const open = Object.assign(document.createElement("a"), {
            href: openUrl,
            target: "_blank",
            rel: "noopener noreferrer",
            className: "btn btn-ghost",
            textContent: "Open link"
          });
          msg.appendChild(open);
        }
        playerStage.replaceChildren(msg);
      }

      function addLoader() {
        const el = document.createElement("div");
        el.className = "pf-loader";
        el.setAttribute("role", "status");
        el.innerHTML = '<i></i><span>Loading film\u2026</span>';
        playerStage.appendChild(el);
        setTimeout(() => { el.lastChild.textContent = "Still loading, please wait\u2026"; }, 8000);
        return el;
      }

      function playInStage(source, title) {
        clearPlayer();
        $("playerOpen").href = source.url || source.embedUrl || "#";
        if (source.embedUrl) {
          const iframe = document.createElement("iframe");
          iframe.src = source.embedUrl;
          iframe.title = title || "Film player";
          iframe.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share");
          iframe.setAttribute("allowfullscreen", "true");
          iframe.referrerPolicy = source.type === "external" ? "no-referrer" : "strict-origin-when-cross-origin";
          // unknown web pages may not redirect this site or open pop-ups
          if (source.type === "external") {
            iframe.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-presentation");
          }
          playerStage.appendChild(iframe);
          const wait = addLoader();
          iframe.addEventListener("load", () => wait.remove());
          return;
        }

        sendReferrer(false);
        const original = source.url || "";
        const PLAY = /([?&])play=(?:true|1|yes)(&|(?=#)|$)/i;
        const [base, hash] = original.split("#");
        const fixed = SIGNED.test(base) || /^(Dropbox|Pixeldrain)$/.test(source.label);
        const other = source.type !== "video" || fixed ? "" : PLAY.test(original)
          ? original.replace(PLAY, (m, a, b) => (b === "&" ? a : ""))
          : base + (base.includes("?") ? "&" : "?") + "play=true" + (hash ? "#" + hash : "");

        // exact link first; then the other form; then the browser's own <video>
        const queue = [{ url: original, art: source.type !== "audio" }];
        if (other) queue.push({ url: other, art: true });
        if (source.type === "video") queue.push({ url: original, art: false });

        const box = document.createElement("div");
        box.className = "rv-player";
        playerStage.appendChild(box);
        let art = null, video = null, engine = null, timer = null, run = 0, problem = null;

        const stop = () => {
          run++;
          clearTimeout(timer);
          if (engine) {
            if (engine.destroy) engine.destroy();
            else if (engine.reset) engine.reset();
            engine = null;
          }
          if (video) {
            video.onerror = null;
            video.pause();
            video.removeAttribute("src");
            video.load();
          }
          if (art) {
            art.destroy(false);
            art = null;
            activeArtPlayer = null;
          }
          video = null;
          box.replaceChildren();
        };
        stopMedia = stop;

        // loading animation: hidden once the video is ready, shown again while it buffers
        const loader = addLoader();
        const show = (on) => () => loader.classList.toggle("is-done", !on);
        ["loadedmetadata", "canplay", "playing", "pause", "seeked"].forEach((n) => box.addEventListener(n, show(false), true));
        box.addEventListener("waiting", show(true), true);

        const fail = () => {
          if (!box.isConnected) return;
          stop();
          stopMedia = null;
          const path = original.split(/[?#]/)[0];
          const looksLikePage = /\.(html?|php|aspx?)$/i.test(path) || !/\.[a-z0-9]{2,5}$/i.test(path);
          if (source.guess && looksLikePage) {
            return playInStage({ type: "external", url: original, embedUrl: other && !PLAY.test(original) ? other : original }, title);
          }
          const names = { 1: "Loading was stopped", 2: "Network error", 3: "The file could not be decoded", 4: "The server refused the link or the format is not supported" };
          const details = [
            problem ? "MediaError " + problem.code + ": " + (names[problem.code] || "Unknown") + (problem.message ? " (" + problem.message + ")" : "") : "No response from the player",
            location.protocol === "https:" && /^http:/i.test(original) ? "This is an http:// link on an https:// site, so the browser may block it" : "",
            path + (original.length > path.length ? "?\u2026" : "")
          ].filter(Boolean);
          showPlayerError("This link could not play here.", () => playInStage(source, title), other && !PLAY.test(original) ? other : original);
          const info = document.createElement("small");
          info.textContent = details.join(" \u2022 ");
          playerStage.querySelector(".player-error p").after(info);
        };

        // move on once, ignoring late events from an attempt already dropped
        const next = (from) => {
          if (from !== run || !box.isConnected) return;
          if (video && video.error) problem = { code: video.error.code, message: video.error.message };
          stop();
          const item = queue.shift();
          if (!item) return fail();
          if (item.art) withArt(item, run);
          else plain(item.url, run);
        };

        const watch = (mine) => {
          clearTimeout(timer);
          timer = setTimeout(() => { if (video && video.readyState === 0) next(mine); }, 15000);
        };

        const attachStream = (el, url, mine) => {
          const isHls = source.type === "hls";
          if (isHls && el.canPlayType("application/vnd.apple.mpegurl")) {
            el.onerror = () => next(mine);
            el.src = url;
            watch(mine);
            return;
          }
          loadScript(
            isHls
              ? "https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js"
              : "https://cdn.jsdelivr.net/npm/dashjs@4.7.4/dist/dash.all.min.js"
          ).then(() => {
            if (mine !== run || !box.isConnected) return;
            if (isHls) {
              if (!window.Hls || !Hls.isSupported()) return next(mine);
              engine = new Hls();
              let retries = 0;
              engine.on(Hls.Events.ERROR, (e, data) => {
                if (!data.fatal) return;
                if (retries++ >= 3) return next(mine);
                if (data.type === Hls.ErrorTypes.MEDIA_ERROR) engine.recoverMediaError();
                else if (data.type === Hls.ErrorTypes.NETWORK_ERROR && data.details !== "manifestLoadError") engine.startLoad();
                else next(mine);
              });
              engine.loadSource(url);
              engine.attachMedia(el);
            } else {
              if (!window.dashjs) return next(mine);
              engine = dashjs.MediaPlayer().create();
              engine.on("error", () => next(mine));
              engine.initialize(el, url, true);
            }
          }).catch(() => next(mine));
        };

        const plain = (url, mine) => {
          video = document.createElement(source.type === "audio" ? "audio" : "video");
          video.controls = true;
          video.autoplay = true;
          video.setAttribute("playsinline", "");
          box.appendChild(video);
          video.onerror = () => next(mine);
          if (source.type === "hls" || source.type === "dash") return attachStream(video, url, mine);
          video.src = url;
          video.play().catch(() => {});
          watch(mine);
        };

        const withArt = (item, mine) => {
          loadScript("https://cdn.jsdelivr.net/npm/artplayer@5.4.0/dist/artplayer.js").then(() => {
            if (mine !== run || !box.isConnected) return;
            const stream = source.type === "hls" || source.type === "dash";
            Artplayer.RECONNECT_TIME_MAX = 0;
            const options = {
              container: box,
              url: item.url,
              id: original,
              theme: "#0a84ff",
              volume: 0.7,
              autoplay: true,
              autoPlayback: true,
              autoOrientation: true,
              playsInline: true,
              setting: true,
              playbackRate: true,
              aspectRatio: true,
              hotkey: true,
              pip: true,
              fullscreen: false,
              controls: [{ position: "right", index: 70, html: "\u26F6", tooltip: "Full screen", click: () => toggleFullscreen() }],
              fullscreenWeb: false,
              miniProgressBar: true,
              layers: [{
                name: "rvCenter",
                html: '<button type="button" data-do="back" aria-label="Back 10 seconds">&#8630; 10</button><button type="button" data-do="toggle" aria-label="Play or pause">&#9199;</button><button type="button" data-do="fwd" aria-label="Forward 10 seconds">10 &#8631;</button>',
                click: (component, event) => {
                  const what = event.target.dataset && event.target.dataset.do;
                  if (what === "back") art.backward = 10;
                  else if (what === "fwd") art.forward = 10;
                  else if (what === "toggle") art.toggle();
                }
              }]
            };
            if (stream) {
              options.type = source.type;
              options.customType = { [source.type]: (el, url) => { video = el; attachStream(el, url, mine); } };
            } else if (/^(MP4|M4V)$/.test(source.label)) {
              options.type = "mp4";
            }
            Artplayer.DBCLICK_FULLSCREEN = false; // double click uses our full screen below
            art = new Artplayer(options);
            activeArtPlayer = art;
            video = art.video;
            if (!stream) {
              art.on("video:error", () => next(mine));
              watch(mine);
            }
          }).catch(() => {
            if (mine !== run || !box.isConnected) return;
            stop();
            plain(item.url, run);
          });
        };

        next(run);
      }

      function setupQualityBar(film) {
        playerQualityBar.replaceChildren();
        const list = [...new Set(film.qualities || [])];
        if (list.length <= 1) {
          playerQualityBar.hidden = true;
          return;
        }
        playerQualityBar.hidden = false;
        const activeQuality = film.quality || list[0];

        list.forEach((quality) => {
          const isInitial = quality === activeQuality;
          const b = Object.assign(document.createElement("button"), {
            type: "button",
            className: "btn " + (isInitial ? "btn-violet" : "btn-ghost"),
            textContent: quality
          });
          b.setAttribute("aria-pressed", String(isInitial));
          b.addEventListener("click", async () => {
            if (b.getAttribute("aria-pressed") === "true") return;
            [...playerQualityBar.children].forEach((el) => {
              const active = el === b;
              el.className = "btn " + (active ? "btn-violet" : "btn-ghost");
              el.setAttribute("aria-pressed", String(active));
            });
            const mine = ++openSeq;
            showLoadingInPlayer(film);
            renderPlayerMeta(film, quality);
            try {
              const link = await realLink(film, quality);
              if (mine !== openSeq) return;
              playInStage(parseFilmLink(link), film.title);
            } catch (err) {
              if (mine !== openSeq) return;
              b.setAttribute("aria-pressed", "false");
              b.className = "btn btn-ghost";
              showPlayerError(err.message || "Could not switch quality.", () => b.click(), null);
            }
          });
          playerQualityBar.appendChild(b);
        });
      }

      async function openPlayerModal(film, sourceInfo) {
        const mine = ++openSeq;
        recordRecent(film);
        playerModalTitle.textContent = film.title ? String(film.title) : "Untitled Film";
        renderPlayerMeta(film);
        setupQualityBar(film);

        if (film.link) {
          apiCall({ action: "view", link: linkOf(film) }).catch(() => {});
        }

        if (sourceInfo && sourceInfo.hidden) {
          showLoadingInPlayer(film);
          try {
            const link = await realLink(film);
            if (mine !== openSeq) return;
            playInStage(parseFilmLink(link), film.title);
          } catch (err) {
            if (mine !== openSeq) return;
            showPlayerError(err.message || "Could not load film link.", () => openPlayerModal(film, sourceInfo), null);
          }
          return;
        }

        openModalEl(playerModal);
        playInStage(sourceInfo || parseFilmLink(film.link), film.title);
      }

      function closePlayerModal() {
        openSeq++;
        if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        playerModal.classList.remove("fill");
        clearPlayer();
        closeModalEl(playerModal);
      }

      // Fullscreen (no conflict with ArtPlayer's built-in F hotkey)
      const fsElement = () => document.fullscreenElement || document.webkitFullscreenElement;
      // Fills the browser window, for places where true full screen is blocked
      function fillWindow() {
        playerModal.classList.add("fill");
        const exit = Object.assign(document.createElement("button"), { type: "button", className: "pf-exit", textContent: "\u2715 Exit full screen" });
        exit.addEventListener("click", leaveFill);
        playerStage.appendChild(exit);
      }
      function leaveFill() {
        playerModal.classList.remove("fill");
        playerStage.querySelector(".pf-exit")?.remove();
      }
      function toggleFullscreen() {
        if (fsElement()) return (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        if (playerModal.classList.contains("fill")) return leaveFill();
        const enter = playerStage.requestFullscreen || playerStage.webkitRequestFullscreen;
        if (enter && (document.fullscreenEnabled || document.webkitFullscreenEnabled)) {
          return Promise.resolve(enter.call(playerStage)).catch(fillWindow);
        }
        const video = playerStage.querySelector("video");
        if (video && video.webkitSupportsFullscreen) return video.webkitEnterFullscreen(); // iPhone
        fillWindow();
      }
      // Full screen: hide the control bar after 3 still seconds; any movement or tap brings it back
      let idleTimer = 0;
      function wakeControls() {
        clearTimeout(idleTimer);
        playerStage.classList.remove("pf-idle");
        if (!fsElement() && !playerModal.classList.contains("fill")) return;
        idleTimer = setTimeout(() => playerStage.classList.add("pf-idle"), 3000);
      }
      ["pointermove", "pointerdown", "keydown", "fullscreenchange", "webkitfullscreenchange"].forEach((name) =>
        document.addEventListener(name, wakeControls, true));
      playerFullBtn.addEventListener("click", () => setTimeout(wakeControls, 100));

      playerStage.addEventListener("dblclick", (e) => {
        if (e.target.closest("video, .art-mask")) toggleFullscreen();
      });

      playerFullBtn.addEventListener("click", toggleFullscreen);
      document.addEventListener("fullscreenchange", () => {
        if (fsElement() && screen.orientation && screen.orientation.lock) {
          screen.orientation.lock("landscape").catch(() => {});
        }
      });
      document.addEventListener("keydown", (e) => {
        if (
          e.key.toLowerCase() === "f" &&
          !e.ctrlKey && !e.metaKey && !e.altKey &&
          playerModal.classList.contains("is-open") &&
          !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
        ) {
          toggleFullscreen();
        }
      });

      // Film Data Storage & Sync
      function saveLocalDb() {}

      function loadFilmArray(films) {
        allFilms = uniqueFilms(films).sort((a, b) => getAddedTimestamp(b.added) - getAddedTimestamp(a.added));
        const chosen = [genreFilter.value, yearFilter.value, qualityFilter.value];
        populateFilters(allFilms);
        [genreFilter, yearFilter, qualityFilter].forEach((el, i) => {
          el.value = chosen[i];
          if (el.selectedIndex < 0) el.value = "";
        });
        applyFilters();
        renderSpotlight();
      }

      function mergeFilms(films) {
        const merged = uniqueFilms([...allFilms, ...(Array.isArray(films) ? films : [])]);
        loadFilmArray(merged);
      }

      function loadFilmsFromLocal() {
        try { localStorage.removeItem(STORAGE_LOCAL_DB_KEY); } catch {}
        loadFilmArray([]);
        pruneRecent();
      }

      // Drop removed films from "Recently watched"
      async function pruneRecent() {
        const list = readRecent();
        if (!list.length) return;
        try {
          const alive = new Set((await byLinks(list.map(linkOf))).map(linkOf));
          localStorage.setItem(recentKey(), JSON.stringify(list.filter((f) => alive.has(linkOf(f)))));
          drawRecent();
        } catch {}
      }

      async function searchBackend(query) {
        const q = String(query || "").trim();
        const seq = ++searchSeq;
        if (q.length < 2) {
          applyFilters();
          return;
        }
        if (filmGrid.hidden) setViewState("loading");
        try {
          const payload = { action: "search", query: q };
          if (currentUser && currentUser.token) payload.token = currentUser.token;
          const data = await apiCall(payload);
          if (seq !== searchSeq) return;
          const films = Array.isArray(data.films) ? data.films : [];
          serverHits = { query: q, links: new Set(), order: [], offset: films.length, total: data.total || films.length };
          addHits(serverHits, films);
          mergeFilms(films);
        } catch (err) {
          if (seq !== searchSeq) return;
          if (currentFilteredFilms.length) {
            applyFilters();
            showToast("Showing saved results. " + err.message);
            return;
          }
          errorTitle.textContent = "Search failed";
          errorMessage.textContent = err.message;
          setViewState("error");
        }
      }

      async function syncDatabaseOnLoad() {
        const savedQuery = searchInput.value.trim();
        if (savedQuery.length >= 2) {
          await searchBackend(savedQuery);
          return;
        }

        // Send token on "top" too so admins receive consistent real URLs (fixes duplicates when adding thumbnails)
        const topPayload = { action: "top" };
        if (currentUser && currentUser.token) topPayload.token = currentUser.token;
        const topRequest = apiCall(topPayload);
        topRequest.catch(() => {});

        try {
          const payload = { action: "latest", limit: 100 };
          if (currentUser && currentUser.token) payload.token = currentUser.token;
          if (!allFilms.length) setViewState("loading");
          const data = await apiCall(payload);
          mergeFilms(Array.isArray(data.films) ? data.films : []);
        } catch (err) {
          if (allFilms.length > 0) {
            showToast("Offline mode: showing " + allFilms.length + " saved films.");
          } else {
            errorTitle.textContent = "Unable to load films";
            errorMessage.textContent = err.message;
            setViewState("error");
          }
        }

        try {
          const data = await topRequest;
          const topList = Array.isArray(data.films) ? data.films : [];
          topLinks = topList.map((f) => linkOf(f));
          topKeys = topList.map((f) => filmDedupKey(f));
          topPicked = Boolean(data.picked);
          homeFilms = Array.isArray(data.home) ? data.home : [];
          mergeFilms(topList.concat(homeFilms));
        } catch {}

        if (currentUser && currentUser.token) {
          await refreshWishlistFromServer();
        }
      }

      // Category Bar & Pages
      const catBar = $("catBar");
      const catSection = $("catSection");
      const catGrid = $("catGrid");
      const catStatus = $("catStatus");
      const catMore = $("catMore");
      const CATEGORIES = {
        movies: ["film", "Movies"],
        "tv-shows": ["drive_tv", "TV shows"],
        "youtube-shows": ["yt_tv", "YouTube shows"],
        cartoons: ["drive_cartoon", "Cartoons"],
        "youtube-cartoons": ["yt_cartoon", "YouTube cartoons"],
        "short-films": ["short_film_or_clip", "Short films"],
        news: ["news", "News"]
      };

      const catLinkEls = Object.entries(CATEGORIES).map(([slug, [, name]]) => {
        const a = Object.assign(document.createElement("a"), { href: "#" + slug, textContent: name });
        catBar.appendChild(a);
        return a;
      });

      const catFilterToggle = Object.assign(document.createElement("button"), {
        type: "button",
        id: "catFilterToggle",
        className: "cat-filter-toggle",
        textContent: "Filters"
      });
      catFilterToggle.setAttribute("aria-expanded", "false");
      catFilterToggle.addEventListener("click", () => {
        filtersManuallyOpen = !filtersManuallyOpen;
        updateHomeBlocksVisibility();
      });
      catBar.appendChild(catFilterToggle);

      let currentCat = null, catOffset = 0, catRun = 0, catSeenKeys = new Set();

      async function loadCategoryBatch() {
        const mine = catRun, cat = currentCat;
        catMore.hidden = true;
        catStatus.textContent = "Loading...";
        try {
          const payload = { action: "search", query: "", category: CATEGORIES[cat][0], offset: catOffset };
          if (currentUser && currentUser.token) payload.token = currentUser.token;
          const data = await apiCall(payload);
          if (mine !== catRun) return;
          const batch = uniqueFilms(data.films || []);
          const fresh = batch.filter((f) => {
            const k = filmDedupKey(f);
            if (catSeenKeys.has(k)) return false;
            catSeenKeys.add(k);
            return true;
          });
          groupShows(fresh).forEach((entry) => {
            // a show already on the page needs no second folder
            if (entry.show && [...catGrid.children].some((c) => c.dataset.show === entry.show.toLowerCase())) return;
            catGrid.appendChild(entryCard(entry));
          });
          catOffset += (data.films || []).length;
          const shownCount = catGrid.childElementCount;
          catStatus.textContent = shownCount
            ? "Showing " + shownCount + (data.total > catOffset ? " of ~" + data.total : " films")
            : "No films in this category yet.";
          catMore.textContent = "Load more";
          catMore.hidden = !(data.films && data.films.length) || catOffset >= data.total;
        } catch (err) {
          if (mine !== catRun) return;
          catStatus.textContent = err.message;
          catMore.textContent = "Try again";
          catMore.hidden = false;
        }
      }

      function routeCategory() {
        const slug = location.hash.slice(1);
        const next = Object.prototype.hasOwnProperty.call(CATEGORIES, slug) ? slug : null;
        catLinkEls.forEach((a) =>
          a.hash === "#" + next ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")
        );
        catBar.parentElement.classList.toggle("in-cat", Boolean(next));
        catSection.hidden = !next;
        if (next === currentCat) return;
        currentCat = next;
        catOffset = 0;
        catRun++;
        catSeenKeys = new Set();
        catGrid.textContent = "";
        if (next) {
          $("catTitle").textContent = CATEGORIES[next][1];
          loadCategoryBatch();
        }
      }

      function leaveCategory() {
        if (!currentCat) return;
        history.replaceState(null, "", location.pathname + location.search);
        routeCategory();
      }

      catMore.addEventListener("click", loadCategoryBatch);
      addEventListener("hashchange", routeCategory);

      const placeholders = () => Array.from({ length: 6 }, () => {
        const el = document.createElement("div");
        el.className = "film-card pf-skel";
        el.setAttribute("aria-hidden", "true");
        el.innerHTML = '<div class="poster-wrap shimmer"></div><div class="card-body"><div class="card-title">&nbsp;</div><div class="card-meta"><span>&nbsp;</span></div></div>';
        return el;
      });
      if (!spotlightTrack.childElementCount) spotlightTrack.append(...placeholders());

      // Homepage Category Shelves (with Retry on temporary network failure)
      (() => {
        const loadShelf = async (section, category) => {
          const track = section.querySelector(".shelf-track");
          track.replaceChildren(...placeholders());
          try {
            const payload = { action: "search", query: "", category };
            if (currentUser && currentUser.token) payload.token = currentUser.token;
            const { films } = await apiCall(payload);
            if (!films || !films.length) return section.remove();
            track.replaceChildren(...groupShows(uniqueFilms(films)).slice(0, 14).map(entryCard));
          } catch {
            const wrap = document.createElement("div");
            wrap.className = "shelf-retry";
            const msg = document.createElement("span");
            msg.textContent = "Could not load this row.";
            const btn = Object.assign(document.createElement("button"), {
              type: "button",
              className: "btn btn-ghost",
              textContent: "Retry"
            });
            btn.addEventListener("click", () => loadShelf(section, category));
            wrap.append(msg, btn);
            track.replaceChildren(wrap);
          }
        };

        const watcher = new IntersectionObserver((entries) => entries.forEach((e) => {
          if (!e.isIntersecting) return;
          watcher.unobserve(e.target);
          loadShelf(e.target, e.target.dataset.category);
        }), { rootMargin: "2500px" }); // load rows early, before the visitor reaches them

        [
          ["film", "Movies", "movies"],
          ["drive_tv", "TV shows", "tv-shows"],
          ["drive_cartoon", "Cartoons", "cartoons"],
          ["short_film_or_clip", "Short films", "short-films"]
        ].forEach(([category, name, slug]) => {
          const section = document.createElement("section");
          section.className = "shelf";
          section.dataset.category = category;
          section.innerHTML =
            '<header><h2 class="spotlight-title">' + name + '</h2><a href="#' + slug + '">See all</a></header><div class="shelf-track"></div>';
          section.querySelector(".shelf-track").append(...placeholders());
          shelvesContainer.appendChild(section);
          watcher.observe(section);
        });
      })();

      // Search Suggestions Dropdown
      const suggestList = document.createElement("div");
      suggestList.className = "suggest";
      suggestList.setAttribute("role", "listbox");
      suggestList.hidden = true;
      searchInput.parentElement.appendChild(suggestList);
      let suggestActive = -1;

      function closeSuggestions() {
        suggestList.hidden = true;
        suggestActive = -1;
      }

      function runSuggestedSearch(text) {
        searchInput.value = text;
        closeSuggestions();
        clearTimeout(searchTimer);
        leaveCategory();
        applyFilters();
        searchBackend(text);
        filmGrid.scrollIntoView({ behavior: "smooth" });
      }

      function showSuggestions() {
        const q = searchInput.value.trim();
        suggestActive = -1;
        suggestList.textContent = "";
        if (q) {
          uniqueFilms(allFilms)
            .map((f) => [getSearchScore(f, q), f])
            .filter((x) => x[0] > 0)
            .sort((a, b) => b[0] - a[0])
            .slice(0, 6)
            .forEach(([, f]) => {
              const item = document.createElement("button");
              item.type = "button";
              item.setAttribute("role", "option");
              item.textContent = f.title || "Untitled Film";
              const info = document.createElement("small");
              info.textContent = [f.year, f.category || f.genre, f.quality].filter(Boolean).join(", ");
              item.appendChild(info);
              item.addEventListener("click", () => runSuggestedSearch(f.title || q));
              suggestList.appendChild(item);
            });
        }
        suggestList.hidden = !suggestList.childElementCount;
      }

      searchInput.addEventListener("input", () => {
        leaveCategory();
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          showSuggestions();
          applyFilters();
          searchBackend(searchInput.value);
        }, 250);
      });
      searchInput.addEventListener("focus", showSuggestions);
      searchInput.addEventListener("keydown", (e) => {
        const items = suggestList.children;
        if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !suggestList.hidden) {
          e.preventDefault();
          suggestActive = (suggestActive + (e.key === "ArrowDown" ? 1 : suggestActive < 0 ? 0 : -1) + items.length) % items.length;
          [...items].forEach((el, i) => el.setAttribute("aria-selected", String(i === suggestActive)));
        } else if (e.key === "Enter" && !e.isComposing) {
          e.preventDefault();
          if (!suggestList.hidden && suggestActive >= 0) items[suggestActive].click();
          else runSuggestedSearch(searchInput.value);
        } else if (e.key === "Escape" && !suggestList.hidden) {
          e.stopPropagation();
          closeSuggestions();
        }
      });

      // RFC-4180 CSV Parser (supports multi-line quoted fields & deduplication)
      function parseCsvRows(text) {
        const rows = [];
        let row = [], cell = "", inQuotes = false;
        const clean = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
        for (let i = 0; i < clean.length; i++) {
          const ch = clean[i];
          if (inQuotes) {
            if (ch === '"') {
              if (clean[i + 1] === '"') { cell += '"'; i++; }
              else inQuotes = false;
            } else {
              cell += ch;
            }
          } else {
            if (ch === '"') inQuotes = true;
            else if (ch === ",") { row.push(cell.trim()); cell = ""; }
            else if (ch === "\n") {
              row.push(cell.trim());
              if (row.some((v) => v !== "")) rows.push(row);
              row = [];
              cell = "";
            } else {
              cell += ch;
            }
          }
        }
        row.push(cell.trim());
        if (row.some((v) => v !== "")) rows.push(row);
        return rows;
      }

      function parseCsvText(text) {
        const rows = parseCsvRows(text);
        if (!rows.length) return { films: [], skipped: 0 };
        const isPlayableLink = (url) => /^https?:\/\/\S+/i.test(String(url || "").trim());
        const headers = rows[0].map((h) => h.toLowerCase());
        const idx = (names) => headers.findIndex((h) => names.includes(h));

        const iAdded = idx(["added", "createdat", "date"]);
        const iTitle = idx(["title", "name"]);
        const iLink = idx(["link", "url"]);
        const iYear = idx(["year"]);
        const iGenre = idx(["genre", "category"]);
        const iQuality = idx(["quality"]);
        const iThumb = idx(["thumb", "thumbnail", "poster", "image"]);
        const hasHeader = iTitle > -1 || iLink > -1;

        const parsed = [];
        let skipped = 0;
        const extractYear = (rawYear, titleText) => {
          const yStr = String(rawYear || "").trim();
          if (!/^https?:\/\//i.test(yStr)) {
            const m = yStr.match(/\b(19\d{2}|20\d{2})\b/);
            if (m) return m[1];
          }
          const tMatch = String(titleText || "").match(/(?:^|[\s(\[-])(19\d{2}|20\d{2})(?:[\s)\]-]|$)/);
          return tMatch ? tMatch[1] : "";
        };

        for (let r = hasHeader ? 1 : 0; r < rows.length; r++) {
          const c = rows[r];
          const title = (iTitle > -1 ? c[iTitle] : (c[1] || c[0])) || "";
          const link = (iLink > -1 ? c[iLink] : (c[2] || c[1])) || "";
          if (!title || !link || !isPlayableLink(link)) {
            skipped++;
            continue;
          }
          const rawYear = iYear > -1 ? (c[iYear] || "") : "";
          const rawGenre = iGenre > -1 ? (c[iGenre] || "") : "";
          const filmObj = {
            added: (iAdded > -1 ? c[iAdded] : "") || new Date().toISOString().slice(0, 10),
            title,
            link,
            year: extractYear(rawYear, title),
            genre: /^https?:\/\//i.test(rawGenre) ? "" : rawGenre,
            quality: (iQuality > -1 ? c[iQuality] : "") || "HD"
          };
          if (iThumb > -1 && /^https?:\/\//i.test(c[iThumb] || "")) filmObj.thumb = c[iThumb];
          parsed.push(filmObj);
        }
        return { films: parsed, skipped };
      }

      // Admin Database Manager
      function renderDbTable() {
        while (dbTableBody.firstChild) dbTableBody.removeChild(dbTableBody.firstChild);
        const filterQ = dbTableFilter.value.trim();
        const sourceList = filterQ ? allFilms.filter((f) => matchesSmartSearch(f, filterQ)) : allFilms;
        dbCountLabel.textContent = sourceList.length + (sourceList.length === 1 ? " entry" : " entries");

        if (!sourceList.length) {
          const tr = document.createElement("tr");
          const td = document.createElement("td");
          td.colSpan = 5;
          td.style.padding = "18px 12px";
          td.style.textAlign = "center";
          td.style.color = "var(--text-muted)";
          td.textContent = filterQ ? "No matching rows in table." : "No films loaded yet. Upload a CSV or click + Add Film.";
          tr.appendChild(td);
          dbTableBody.appendChild(tr);
          return;
        }

        const frag = document.createDocumentFragment();
        const slice = sourceList.slice(0, visibleDbLimit);

        slice.forEach((film) => {
          const tr = document.createElement("tr");
          tr.style.borderTop = "1px solid var(--border-subtle)";

          const tdTitle = document.createElement("td");
          tdTitle.style.cssText = "padding:10px 12px;font-weight:600";
          tdTitle.textContent = film.title || "Untitled";

          const tdYear = document.createElement("td");
          tdYear.style.cssText = "padding:10px 12px;color:var(--text-secondary)";
          tdYear.textContent = film.year || "";

          const tdGenre = document.createElement("td");
          tdGenre.style.cssText = "padding:10px 12px;color:var(--text-secondary)";
          tdGenre.textContent = film.category || film.genre || "";

          const tdQuality = document.createElement("td");
          tdQuality.style.cssText = "padding:10px 12px;color:var(--amber)";
          tdQuality.textContent = film.quality || "";

          const tdActions = document.createElement("td");
          tdActions.style.cssText = "padding:10px 12px;text-align:right;white-space:nowrap";

          const editBtn = document.createElement("button");
          editBtn.type = "button";
          editBtn.className = "btn btn-ghost";
          editBtn.style.cssText = "height:30px;padding:0 10px;font-size:0.78rem;margin-right:6px";
          editBtn.textContent = "Edit";
          editBtn.addEventListener("click", () => {
            dbEditOrigLink.value = linkOf(film);
            dbEditTitle.value = film.title || "";
            dbEditLink.value = film.link || "";
            dbEditYear.value = film.year || "";
            dbEditGenre.value = film.category || film.genre || "";
            dbEditQuality.value = film.quality || "";
            dbEditForm.hidden = false;
            dbEditTitle.focus();
          });

          const delBtn = document.createElement("button");
          delBtn.type = "button";
          delBtn.className = "btn btn-ghost";
          delBtn.style.cssText = "height:30px;padding:0 10px;font-size:0.78rem;color:var(--rose)";
          delBtn.textContent = "Delete";
          delBtn.addEventListener("click", async () => {
            if (!confirm("Delete “" + (film.title || "this film") + "”?")) return;
            const targetLink = linkOf(film);
            const targetKey = filmDedupKey(film);
            if (isAdmin() && currentUser.token) {
              try {
                await apiCall({ action: "remove", token: currentUser.token, link: targetLink });
              } catch (err) {
                showToast("Not deleted: " + err.message);
                return;
              }
            }
            homeFilms = homeFilms.filter((f) => linkOf(f) !== targetLink && filmDedupKey(f) !== targetKey);
            topLinks = topLinks.filter((l) => l !== targetLink);
            topKeys = topKeys.filter((k) => k !== targetKey);
            const next = allFilms.filter((f) => linkOf(f) !== targetLink && filmDedupKey(f) !== targetKey);
            saveLocalDb(next);
            loadFilmArray(next);
            renderDbTable();
            showToast("Deleted film.");
          });

          tdActions.append(editBtn, delBtn);
          tr.append(tdTitle, tdYear, tdGenre, tdQuality, tdActions);
          frag.appendChild(tr);
        });

        if (sourceList.length > visibleDbLimit) {
          const trMore = document.createElement("tr");
          const tdMore = document.createElement("td");
          tdMore.colSpan = 5;
          tdMore.style.cssText = "padding:12px;text-align:center";
          const moreBtn = document.createElement("button");
          moreBtn.type = "button";
          moreBtn.className = "btn btn-violet";
          moreBtn.textContent = "Show More Rows (" + (sourceList.length - visibleDbLimit) + " remaining)";
          moreBtn.addEventListener("click", () => { visibleDbLimit += 100; renderDbTable(); });
          tdMore.appendChild(moreBtn);
          trMore.appendChild(tdMore);
          frag.appendChild(trMore);
        }

        dbTableBody.appendChild(frag);
      }

      dbTableFilter.addEventListener("input", () => {
        visibleDbLimit = 100;
        renderDbTable();
      });

      async function loadAdminUsers() {
        if (!isAdmin() || !currentUser.token) return;
        adminUsersBox.textContent = "Loading members...";
        try {
          const { users } = await apiCall({ action: "users", token: currentUser.token });
          const table = document.createElement("table");
          table.style.cssText = "width:100%;text-align:left;border-spacing:12px 6px";
          const addRow = (cells, tag) => {
            const tr = table.insertRow();
            cells.forEach((text) => {
              const cell = document.createElement(tag);
              cell.textContent = text;
              tr.appendChild(cell);
            });
          };
          const day = (v) => (v ? new Date(v).toLocaleDateString() : "-");
          addRow(["User (" + users.length + ")", "Sign-in", "Role", "Joined", "Last login"], "th");
          users.forEach((u) => addRow([u.name, u.type, u.role, day(u.joined), day(u.lastLogin)], "td"));
          adminUsersBox.replaceChildren(table);
        } catch (err) {
          adminUsersBox.textContent = err.message;
        }
      }

      // Admin Edit/Remove, Home Page & Top 10 Pickers
      let adminPicks = [];
      let adminHomePicks = [];
      let selectedEditFilm = null;

      function smallBtn(text, onClick) {
        const b = Object.assign(document.createElement("button"), { type: "button", textContent: text });
        b.addEventListener("click", onClick);
        return b;
      }

      function bindAdminFinder(inputId, outId, statusId, onChoose) {
        $(inputId).addEventListener("keydown", async (e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          const q = e.target.value.trim();
          if (!q) return;
          $(statusId).textContent = "Searching...";
          try {
            const { films } = await apiCall({ action: "search", query: q, token: currentUser.token });
            const unique = uniqueFilms(films || []);
            $(outId).replaceChildren(
              ...unique.slice(0, 8).map((f) => smallBtn(f.title || "Untitled", () => {
                onChoose(f);
                $(outId).replaceChildren();
              }))
            );
            $(statusId).textContent = unique.length ? "" : "No films found.";
          } catch (err) {
            $(statusId).textContent = err.message;
          }
        });
      }

      function updateThumbPreview(url, id = "edThumbPreview") {
        const img = $(id);
        if (url && /^https?:\/\//i.test(url)) {
          img.src = url;
          img.hidden = false;
        } else {
          img.hidden = true;
          img.removeAttribute("src");
        }
      }

      $("edThumb").addEventListener("input", (e) => updateThumbPreview(e.target.value.trim()));
      $("edThumbPreview").addEventListener("error", () => { $("edThumbPreview").hidden = true; });

      bindAdminFinder("edSearch", "edResults", "edStatus", (f) => {
        selectedEditFilm = f;
        $("edTitle").value = f.title || "";
        $("edThumb").value = f.thumb || "";
        $("edViews").value = f.views || 0;
        $("edBanner").value = f.banner || "";
        updateThumbPreview(f.banner || "", "edBannerPreview");
        updateThumbPreview(f.thumb || "");
        $("edStatus").textContent = "Editing: " + (f.title || "Untitled");
      });

      $("edSave").addEventListener("click", async () => {
        const target = selectedEditFilm;
        if (!target) {
          $("edStatus").textContent = "Search and pick a film first.";
          return;
        }
        const title = $("edTitle").value.trim();
        if (!title) {
          $("edStatus").textContent = "Title cannot be empty.";
          return;
        }
        const thumb = $("edThumb").value.trim();
        const banner = $("edBanner").value.trim();
        const views = Math.max(0, parseInt($("edViews").value, 10) || 0);
        const targetLink = linkOf(target);
        const oldKey = filmDedupKey(target);

        $("edSave").disabled = true;
        $("edStatus").textContent = "Saving...";
        try {
          await apiCall({ action: "editFilm", token: currentUser.token, link: targetLink, title, thumb, views, banner: banner === (target.banner || "") ? undefined : banner });
          const updated = Object.assign({}, target, { title, thumb, banner, views, link: targetLink });
          selectedEditFilm = updated;

          let matchedInAll = false;
          const replaceMatch = (f) => {
            if (linkOf(f) === targetLink || filmDedupKey(f) === oldKey) {
              matchedInAll = true;
              return Object.assign({}, f, updated, { link: targetLink });
            }
            return f;
          };

          homeFilms = uniqueFilms(homeFilms.map((f) =>
            (linkOf(f) === targetLink || filmDedupKey(f) === oldKey)
              ? Object.assign({}, f, updated, { link: targetLink })
              : f
          ));

          const nextAll = allFilms.map(replaceMatch);
          if (!matchedInAll) nextAll.unshift(updated);

          const deduped = uniqueFilms(nextAll);
          saveLocalDb(deduped);
          loadFilmArray(deduped);
          renderDbTable();
          drawRecent();
          try {
            const count = await renameInSupabase(targetLink, title);
            $("edStatus").textContent = count ? "Saved." : "Saved.";
            showToast("Updated: " + title);
          } catch (err) {
            $("edStatus").textContent = "Could not save: " + err.message;
          }
        } catch (err) {
          $("edStatus").textContent = err.message;
        } finally {
          $("edSave").disabled = false;
        }
      });

      [["edFile", "edThumb", 960], ["edBannerFile", "edBanner", 1920]].forEach(([input, field, max]) => {
        $(input).addEventListener("change", async (e) => {
          const file = e.target.files && e.target.files[0];
          if (!file) return;
          $("edSave").disabled = true;
          $("edStatus").textContent = "Uploading image...";
          try {
            const picture = await createImageBitmap(file);
            const scale = Math.min(1, max / picture.width);
            const canvas = Object.assign(document.createElement("canvas"), {
              width: Math.round(picture.width * scale),
              height: Math.round(picture.height * scale)
            });
            const paint = canvas.getContext("2d");
            paint.imageSmoothingQuality = "high";
            paint.drawImage(picture, 0, 0, canvas.width, canvas.height);
            const { url } = await apiCall({ action: "uploadThumb", image: canvas.toDataURL("image/jpeg", 0.92) });
            $(field).value = url;
            updateThumbPreview(url, field + "Preview");
            $("edStatus").textContent = "Image uploaded. Press Save changes.";
          } catch (err) {
            $("edStatus").textContent = "Upload failed. " + err.message;
          } finally {
            $("edSave").disabled = false;
            e.target.value = "";
          }
        });
      });

      $("edRemove").addEventListener("click", async () => {
        const target = selectedEditFilm;
        if (!target || !confirm("Remove “" + target.title + "” from the site?")) return;
        const targetLink = linkOf(target);
        const targetKey = filmDedupKey(target);
        $("edStatus").textContent = "Removing...";
        try {
          await apiCall({ action: "remove", token: currentUser.token, link: targetLink });
          if (selectedEditFilm === target) selectedEditFilm = null;
          homeFilms = homeFilms.filter((f) => linkOf(f) !== targetLink && filmDedupKey(f) !== targetKey);
          topLinks = topLinks.filter((l) => l !== targetLink);
          topKeys = topKeys.filter((k) => k !== targetKey);
          const next = allFilms.filter((f) => linkOf(f) !== targetLink && filmDedupKey(f) !== targetKey);
          saveLocalDb(next);
          loadFilmArray(next);
          renderDbTable();
          updateThumbPreview("");
          $("edTitle").value = "";
          $("edThumb").value = "";
          $("edViews").value = "";
          $("edStatus").textContent = "Removed.";
        } catch (err) {
          $("edStatus").textContent = err.message;
        }
      });

      // Home Page Picker
      function drawHomePicks() {
        $("homeList").replaceChildren(...adminHomePicks.map((f, i) => {
          const li = document.createElement("li");
          li.append((f.title || "Untitled Film") + " ", smallBtn("Remove", () => {
            adminHomePicks.splice(i, 1);
            drawHomePicks();
          }));
          return li;
        }));
      }

      bindAdminFinder("homeSearch", "homeResults", "homeStatus", (f) => {
        if (adminHomePicks.length >= 24) {
          $("homeStatus").textContent = "Maximum 24 films reached.";
          return;
        }
        if (!adminHomePicks.some((p) => filmDedupKey(p) === filmDedupKey(f))) {
          adminHomePicks.push(f);
          drawHomePicks();
        }
      });

      $("homeSave").addEventListener("click", async () => {
        $("homeStatus").textContent = "Saving...";
        try {
          await apiCall({
            action: "setTop",
            list: "home",
            token: currentUser.token,
            films: adminHomePicks.map((f) => ({ link: linkOf(f) }))
          });
          homeFilms = adminHomePicks.slice();
          mergeFilms(homeFilms);
          applyFilters();
          $("homeStatus").textContent = "Home page saved.";
        } catch (err) {
          $("homeStatus").textContent = err.message;
        }
      });

      // Top 10 Picker (instant local filter + Enter for full server catalog search)
      function drawTopPicks() {
        $("pickList").replaceChildren(...adminPicks.map((f, i) => {
          const li = document.createElement("li");
          li.append(
            (f.title || "Untitled Film") + " ",
            smallBtn("Up", () => {
              if (i > 0) { adminPicks.splice(i - 1, 0, adminPicks.splice(i, 1)[0]); drawTopPicks(); }
            }),
            smallBtn("Down", () => {
              if (i < adminPicks.length - 1) { adminPicks.splice(i + 1, 0, adminPicks.splice(i, 1)[0]); drawTopPicks(); }
            }),
            smallBtn("Remove", () => {
              adminPicks.splice(i, 1);
              drawTopPicks();
            })
          );
          return li;
        }));
      }

      function addToTopPicks(f) {
        if (adminPicks.length >= 10) {
          $("pickStatus").textContent = "Remove a film first. The list holds 10.";
          return;
        }
        if (adminPicks.some((p) => filmDedupKey(p) === filmDedupKey(f))) {
          $("pickStatus").textContent = "Already in Top 10.";
          return;
        }
        adminPicks.push(f);
        $("pickSearch").value = "";
        $("pickResults").replaceChildren();
        $("pickStatus").textContent = "";
        drawTopPicks();
      }

      $("pickSearch").addEventListener("input", (e) => {
        const q = e.target.value.trim();
        const found = q.length < 2
          ? []
          : uniqueFilms(allFilms)
              .filter((f) => matchesSmartSearch(f, q) && !adminPicks.some((p) => filmDedupKey(p) === filmDedupKey(f)))
              .slice(0, 6);
        $("pickResults").replaceChildren(...found.map((f) => smallBtn("Add " + (f.title || "Untitled Film"), () => addToTopPicks(f))));
      });

      bindAdminFinder("pickSearch", "pickResults", "pickStatus", addToTopPicks);

      $("pickSave").addEventListener("click", async () => {
        $("pickStatus").textContent = "Saving...";
        try {
          const films = adminPicks.map((f) => ({
            title: f.title,
            link: linkOf(f),
            year: f.year,
            category: f.category || f.genre,
            quality: f.quality
          }));
          const res = await apiCall({ action: "setTop", token: currentUser.token, films });
          if (!res.saved) throw new Error("Could not save the list.");
          topLinks = adminPicks.map(linkOf);
          topKeys = adminPicks.map(filmDedupKey);
          topPicked = adminPicks.length > 0;
          mergeFilms(adminPicks);
          renderSpotlight();
          $("pickStatus").textContent = "Top 10 saved for all visitors.";
        } catch (err) {
          $("pickStatus").textContent = "Not saved. " + err.message;
        }
      });

      function openDbModal() {
        visibleDbLimit = 100;
        closeUserDropdown();
        dbEditForm.hidden = true;
        dbTableFilter.value = "";
        adminHomePicks = homeFilms.slice();
        adminPicks = topPicked
          ? topLinks.map((l, idx) =>
              allFilms.find((f) => linkOf(f) === l || (topKeys[idx] && filmDedupKey(f) === topKeys[idx]))
            ).filter(Boolean)
          : [];
        $("pickStatus").textContent = "";
        $("homeStatus").textContent = "";
        drawHomePicks();
        drawTopPicks();
        renderDbTable();
        loadAdminUsers();
        openModalEl(dbModal);
      }

      function closeDbModal() {
        closeModalEl(dbModal);
      }

      // Global Event Listeners
      brandHomeLink.addEventListener("click", (e) => {
        e.preventDefault();
        doReset();
        scrollTo({ top: 0, behavior: "smooth" });
      });

      openSignInBtn.addEventListener("click", () => openAuthModal("signin"));
      openJoinBtn.addEventListener("click", () => openAuthModal("signup"));
      authCloseBtn.addEventListener("click", closeAuthModal);
      authModal.addEventListener("click", (e) => { if (e.target === authModal) closeAuthModal(); });
      authTabs.forEach((tab) => tab.addEventListener("click", () => setAuthMode(tab.dataset.authTab)));

      authForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const username = authEmail.value.trim().toLowerCase();
        const password = authPassword.value;
        authError.hidden = true;

        if (!/^\S+@\S+\.\S+$/.test(username)) {
          authError.textContent = "Enter your email address.";
          authError.hidden = false;
          authEmail.focus();
          return;
        }
        if (authMode === "signup" ? password.length < 8 : !password) {
          authError.textContent = authMode === "signup"
            ? "Password must be at least 8 characters."
            : "Please enter your password.";
          authError.hidden = false;
          authPassword.focus();
          return;
        }

        authSubmitBtn.disabled = true;
        try {
          const data = await apiCall({ action: authMode === "signup" ? "register" : "login", username, password });
          currentUser = { token: data.token, name: data.name, admin: Boolean(data.admin) };
          try { localStorage.setItem(STORAGE_SESSION_KEY, JSON.stringify(currentUser)); } catch {}
          renderAuthUI(true);
          closeAuthModal();
          refreshWishlistFromServer();
          showToast("Welcome, " + currentUser.name + "!");
        } catch (err) {
          authError.textContent = err.message || "Authentication failed.";
          authError.hidden = false;
        } finally {
          authSubmitBtn.disabled = false;
        }
      });

      document.addEventListener("keydown", (e) => {
        if (e.key !== "/" || /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName) || document.querySelector(".is-open")) return;
        e.preventDefault();
        searchInput.focus();
      });

      userMenuTrigger.addEventListener("click", (e) => {
        e.stopPropagation();
        const open = userDropdown.classList.toggle("is-open");
        userMenuTrigger.setAttribute("aria-expanded", String(open));
      });

      document.addEventListener("click", (e) => {
        if (!userMenuWrap.contains(e.target)) closeUserDropdown();
        if (!searchInput.parentElement.contains(e.target)) closeSuggestions();
      });

      dropdownWatchlistBtn.addEventListener("click", () => {
        closeUserDropdown();
        leaveCategory();
        setActiveNav("mylist");
      });
      dropdownAdminDbBtn.addEventListener("click", openDbModal);
      dropdownSignOutBtn.addEventListener("click", () => {
        if (currentUser && currentUser.token) {
          apiCall({ action: "logout", token: currentUser.token }).catch(() => {});
        }
        try { localStorage.removeItem(STORAGE_SESSION_KEY); } catch {}
        currentUser = null;
        watchlistLinks.clear();
        renderAuthUI(true);
        showToast("Signed out.");
        if (activeView === "mylist") setActiveNav("all");
        else applyFilters();
      });

      navLinks.forEach((l) => l.addEventListener("click", () => {
        leaveCategory();
        setActiveNav(l.dataset.nav);
      }));

      genreFilter.addEventListener("change", applyFilters);
      yearFilter.addEventListener("change", applyFilters);
      qualityFilter.addEventListener("change", applyFilters);

      function doReset() {
        searchInput.value = "";
        genreFilter.value = "";
        yearFilter.value = "";
        qualityFilter.value = "";
        filtersManuallyOpen = false;
        closeSuggestions();
        leaveCategory();
        setActiveNav("all");
      }

      resetBtn.addEventListener("click", doReset);
      emptyResetBtn.addEventListener("click", doReset);
      retryBtn.addEventListener("click", () =>
        searchInput.value.trim().length >= 2 ? searchBackend(searchInput.value) : syncDatabaseOnLoad()
      );

      playerCloseBtn.addEventListener("click", closePlayerModal);
      playerModal.addEventListener("click", (e) => { if (e.target === playerModal) closePlayerModal(); });

      dbCloseBtn.addEventListener("click", closeDbModal);
      dbModal.addEventListener("click", (e) => { if (e.target === dbModal) closeDbModal(); });

      csvFileInput.addEventListener("change", (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          const rawText = String(reader.result || "");
          const { films: imported, skipped } = parseCsvText(rawText);
          if (!imported.length) {
            showToast("No valid web links found in CSV (" + skipped + " skipped).");
            return;
          }
          apiCall({ items: imported.map((f) => ({ title: f.title, link: f.link, year: f.year || "", genre: f.category || f.genre || "", quality: f.quality || "", thumb: f.thumb || "" })) })
            .then((r) => { showToast("Saved to database: " + r.saved + " new."); mergeFilms(imported); renderDbTable(); })
            .catch((err) => showToast("Not saved: " + err.message));
        };
        reader.readAsText(file);
        csvFileInput.value = "";
      });

      dbAddFilmBtn.addEventListener("click", () => {
        dbEditOrigLink.value = "";
        dbEditForm.reset();
        dbEditForm.hidden = false;
        dbEditTitle.focus();
      });

      dbCancelEditBtn.addEventListener("click", () => { dbEditForm.hidden = true; });

      dbEditForm.addEventListener("submit", async (e) => {
        e.preventDefault();
        const origLink = dbEditOrigLink.value.trim();
        const existing = origLink ? allFilms.find((f) => linkOf(f) === origLink) : null;
        const entry = Object.assign({}, existing || {}, {
          added: (existing && existing.added) || new Date().toISOString().slice(0, 10),
          title: dbEditTitle.value.trim(),
          link: dbEditLink.value.trim(),
          year: dbEditYear.value.trim(),
          genre: dbEditGenre.value.trim(),
          category: dbEditGenre.value.trim(),
          quality: dbEditQuality.value.trim() || "HD"
        });

        if (!entry.title || !entry.link) {
          showToast("Title and Link are required.");
          return;
        }

        if (existing && isAdmin() && currentUser.token && entry.link === origLink) {
          try {
            await apiCall({
              action: "editFilm",
              token: currentUser.token,
              link: origLink,
              title: entry.title,
              thumb: entry.thumb || "",
              views: Number(entry.views) || 0
            });
          } catch {}
          try {
            await renameInSupabase(origLink, entry.title);
          } catch (err) {
            showToast("Title not changed in Supabase: " + err.message);
          }
        }

        if (!existing || entry.link !== origLink) {
          try {
            await apiCall({ items: [{ title: entry.title, link: entry.link, year: entry.year, genre: entry.genre, quality: entry.quality }] });
          } catch (err) {
            showToast("Not saved: " + err.message);
            return;
          }
        }

        const next = allFilms.filter((f) => linkOf(f) !== origLink && linkOf(f) !== entry.link);
        next.unshift(entry);
        saveLocalDb(next);
        loadFilmArray(next);
        renderDbTable();
        dbEditForm.hidden = true;
        showToast("Saved film.");
      });

      dbSyncSheetBtn.addEventListener("click", async () => {
        if (!allFilms.length) {
          dbSyncStatus.textContent = "No films to sync yet.";
          showToast("No films to sync. Upload a CSV or add films first.");
          return;
        }
        if (!isAdmin()) {
          dbSyncStatus.textContent = "Sign in as admin to sync.";
          return;
        }

        const batchSize = 200;
        let totalSaved = 0, totalDupes = 0;
        dbSyncSheetBtn.disabled = true;
        const originalText = dbSyncSheetBtn.textContent;
        dbSyncStatus.textContent = "Saving to the database...";

        try {
          for (let i = 0; i < allFilms.length; i += batchSize) {
            const chunk = allFilms.slice(i, i + batchSize).map((f) => ({
              title: f.title || "",
              link: f.link || "",
              year: f.year || "",
              genre: f.category || f.genre || "",
              quality: f.quality || "HD",
              mediaType: ["youtube", "drive"].includes(parseFilmLink(f.link).type) ? parseFilmLink(f.link).type : "external",
              sourceUrl: "",
              notes: ""
            }));
            const done = Math.min(i + batchSize, allFilms.length);
            const progressText = "Syncing " + done + " / " + allFilms.length + "...";
            dbSyncSheetBtn.textContent = progressText;
            dbSyncStatus.textContent = progressText;
            const res = await apiCall({ token: currentUser.token, items: chunk });
            totalSaved += res.saved || 0;
            totalDupes += res.duplicates || 0;
          }
          const summary = "Synced! Saved " + totalSaved + " new (" + totalDupes + " duplicates skipped).";
          dbSyncStatus.textContent = summary;
          showToast(summary);
        } catch (err) {
          const errMsg = "Sync error: " + (err.message || "Failed to sync.");
          dbSyncStatus.textContent = errMsg;
          showToast(errMsg);
        } finally {
          dbSyncSheetBtn.disabled = false;
          dbSyncSheetBtn.textContent = originalText;
        }
      });

      dbExportCsvBtn.addEventListener("click", () => {
        const esc = (v) => '"' + String(v || "").replace(/"/g, '""') + '"';
        const rows = ["added,title,link,year,genre,quality,thumb"];
        allFilms.forEach((f) =>
          rows.push([f.added, f.title, f.link, f.year, f.category || f.genre, f.quality, f.thumb].map(esc).join(","))
        );
        const url = URL.createObjectURL(new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" }));
        const a = document.createElement("a");
        a.href = url;
        a.download = "reelvault-database.csv";
        a.click();
        URL.revokeObjectURL(url);
      });

      dbClearAllBtn.addEventListener("click", () => {
        if (!confirm("Clear cached films saved in this browser?")) return;
        clearApiCaches();
        saveLocalDb([]);
        loadFilmArray([]);
        renderDbTable();
        showToast("Cleared local browser cache.");
      });

      // Keyboard Shortcuts (Topmost layer only on Escape; "/" focuses search)
      document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
          if (!suggestList.hidden) { closeSuggestions(); return; }
          if (userDropdown.classList.contains("is-open")) { closeUserDropdown(); return; }
          if (playerModal.classList.contains("is-open")) { closePlayerModal(); return; }
          if (authModal.classList.contains("is-open")) { closeAuthModal(); return; }
          if (dbModal.classList.contains("is-open")) { closeDbModal(); return; }
        } else if (
          e.key === "/" &&
          !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)
        ) {
          e.preventDefault();
          searchInput.focus();
        }
      });

      // Back-to-top button
      const toTopBtn = $("toTop");
      toTopBtn.addEventListener("click", () => scrollTo({ top: 0, behavior: "smooth" }));
      addEventListener("scroll", () => { toTopBtn.hidden = scrollY < 600; }, { passive: true });

      // Viewer Copy/Right-click Guard (non-blocking; no false-positive debugger freeze)
      (() => {
        const isViewer = () => !isAdmin();
        const typing = (e) => e.target && e.target.closest && e.target.closest("input, textarea");
        ["contextmenu", "dragstart", "copy"].forEach((type) =>
          document.addEventListener(type, (e) => {
            if (isViewer() && !typing(e)) e.preventDefault();
          })
        );
        document.addEventListener("keydown", (e) => {
          const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
          if (
            isViewer() &&
            (k === "f12" || (mod && (k === "u" || k === "s")) || (mod && (e.shiftKey || e.altKey) && ["i", "j", "c"].includes(k)))
          ) {
            e.preventDefault();
          }
        });
      })();

      // Show rows as the visitor scrolls to them
      if ("IntersectionObserver" in window) {
        const revealer = new IntersectionObserver((entries) => entries.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.classList.add("is-in");
          revealer.unobserve(e.target);
        }), { threshold: 0, rootMargin: "0px 0px -60px 0px" });
        [spotlightSection, recentSection, filmGrid, ...shelvesContainer.children].forEach((el) => {
          el.classList.add("reveal");
          revealer.observe(el);
        });
      }

      // Light entrance animation: move and fade only, once per card
      if ("IntersectionObserver" in window && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const seen = new IntersectionObserver((entries) => {
          let n = 0;
          entries.forEach((e) => {
            if (!e.isIntersecting) return;
            seen.unobserve(e.target); // once per card, so nothing blinks when scrolling back
            // only cards coming up from the bottom edge: never hide one that is already on screen
            if (e.boundingClientRect.top < innerHeight * 0.75) return;
            e.target.animate(
              [{ opacity: 0.25, translate: "0 24px" }, { opacity: 1, translate: "0 0" }],
              { duration: 500, delay: Math.min(n++, 4) * 40, easing: "cubic-bezier(.16,1,.3,1)", fill: "backwards" });
          });
        }, { threshold: 0 });
        const watch = (root) => root.querySelectorAll(".film-card:not(.pf-skel)").forEach((el) => seen.observe(el));
        new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach((node) => {
          if (node.nodeType !== 1) return;
          if (node.matches(".film-card:not(.pf-skel)")) seen.observe(node);
          else watch(node);
        }))).observe($("top"), { childList: true, subtree: true });
        watch(document);
      }

      // Arrow buttons for the rows, since their scroll bars are hidden
      document.querySelectorAll(".spotlight-track, .shelf-track").forEach((track) => {
        const wrap = Object.assign(document.createElement("div"), { className: "row-wrap" });
        track.before(wrap);
        wrap.append(track);
        [[-1, "\u2039", "Scroll left"], [1, "\u203A", "Scroll right"]].forEach(([dir, sign, label]) => {
          const b = Object.assign(document.createElement("button"), { type: "button", className: "row-arrow " + (dir < 0 ? "is-prev" : "is-next"), textContent: sign });
          b.setAttribute("aria-label", label);
          b.addEventListener("click", () => track.scrollBy({ left: dir * (track.clientWidth - 12), behavior: "smooth" }));
          wrap.append(b);
        });
      });

      // Startup
      restoreSession();
      loadFilmsFromLocal();
      drawRecent();
      routeCategory();
      syncDatabaseOnLoad();
    })();
  
