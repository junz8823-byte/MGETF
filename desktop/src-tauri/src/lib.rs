use std::time::{SystemTime, UNIX_EPOCH};

use tauri::{
    menu::{Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::NewWindowResponse,
    window::Color,
    AppHandle, LogicalSize, Manager, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_window_state::{AppHandleExt, StateFlags, WindowExt};
use url::Url;

const APP_URL: &str = "https://junz8823-byte.github.io/MGETF/";
const APP_HOST: &str = "junz8823-byte.github.io";
const MAIN_WINDOW_LABEL: &str = "main";
const WINDOW_TITLE: &str = "MGETF - 美股核心 ETF 监控看板";

const DEFAULT_WIDTH: f64 = 1440.0;
const DEFAULT_HEIGHT: f64 = 900.0;
const MIN_WIDTH: f64 = 1024.0;
const MIN_HEIGHT: f64 = 680.0;

const TRAY_ID: &str = "mgetf-tray";
const MENU_SHOW: &str = "tray_show";
const MENU_FORCE_RELOAD: &str = "tray_force_reload";
const MENU_OPEN_BROWSER: &str = "tray_open_browser";
const MENU_QUIT: &str = "tray_quit";

/// Injected into the top-level remote dashboard frame to provide:
/// 1. Clean URL restoration after cache-busting reloads (`_mgetf_reload`).
/// 2. Cache-bypassing force reload (`__mgetfForceReload`) that preserves `localStorage`.
/// 3. Native-feeling right-click context menu with force refresh / bypass cache.
/// 4. F5 / Ctrl+R / Ctrl+Shift+R / Ctrl+F5 mapped to force reload.
const REMOTE_SHELL_INIT_SCRIPT: &str = r##"
(function () {
  if (window.top !== window.self) return;
  if (window.__MGETF_DESKTOP_SHELL_INIT__) return;
  window.__MGETF_DESKTOP_SHELL_INIT__ = true;

  var APP_HOST = "junz8823-byte.github.io";
  var APP_HOME = "https://junz8823-byte.github.io/MGETF/";
  var RELOAD_PARAM = "_mgetf_reload";

  function isAppHost() {
    return window.location.hostname.toLowerCase() === APP_HOST;
  }

  function stripReloadParamFromAddressBar() {
    if (!isAppHost()) return;
    try {
      var u = new URL(window.location.href);
      if (u.searchParams.has(RELOAD_PARAM)) {
        u.searchParams.delete(RELOAD_PARAM);
        window.history.replaceState(window.history.state, "", u.toString());
      }
    } catch (_err) {}
  }

  function forceReload() {
    if (!isAppHost()) {
      window.location.replace(APP_HOME + "?" + RELOAD_PARAM + "=" + Date.now());
      return;
    }

    var tasks = [];

    if (typeof window.caches !== "undefined" && window.caches && typeof window.caches.keys === "function") {
      tasks.push(
        window.caches
          .keys()
          .then(function (keys) {
            return Promise.all(
              keys.map(function (k) {
                return window.caches.delete(k);
              })
            );
          })
          .catch(function () {})
      );
    }

    var cleanUrl = APP_HOME;
    var bustUrl = APP_HOME + "?" + RELOAD_PARAM + "=" + Date.now();
    try {
      var current = new URL(window.location.href);
      current.searchParams.delete(RELOAD_PARAM);
      cleanUrl = current.toString();
      var next = new URL(cleanUrl);
      next.searchParams.set(RELOAD_PARAM, String(Date.now()));
      bustUrl = next.toString();
    } catch (_err) {}

    var reloadOpts = { cache: "reload", credentials: "same-origin" };
    tasks.push(fetch(cleanUrl, reloadOpts).catch(function () {}));
    tasks.push(fetch(APP_HOME + "data/manifest.json", reloadOpts).catch(function () {}));
    tasks.push(fetch(APP_HOME + "data/latest.json", reloadOpts).catch(function () {}));

    var timeout = new Promise(function (resolve) {
      setTimeout(resolve, 2500);
    });

    Promise.race([Promise.all(tasks), timeout]).finally(function () {
      window.location.replace(bustUrl);
    });
  }

  window.__mgetfForceReload = forceReload;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", stripReloadParamFromAddressBar, { once: true });
  } else {
    stripReloadParamFromAddressBar();
  }

  var menuEl = null;

  function removeContextMenu() {
    if (menuEl && menuEl.parentNode) {
      menuEl.parentNode.removeChild(menuEl);
    }
    menuEl = null;
  }

  function isEditableTarget(target) {
    if (!target || !(target instanceof Element)) return false;
    var tag = target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    return target.isContentEditable || Boolean(target.closest("[contenteditable='true']"));
  }

  function copyText(text) {
    if (!text) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).catch(function () {});
    } else {
      try {
        document.execCommand("copy");
      } catch (_err) {}
    }
  }

  function buildContextMenu(x, y, selectedText) {
    removeContextMenu();
    if (!document.body) return;

    var isLight = document.documentElement.getAttribute("data-theme") === "light";
    var bg = isLight ? "#ffffff" : "#1e222d";
    var border = isLight ? "rgba(15, 23, 42, 0.14)" : "rgba(148, 163, 184, 0.22)";
    var fg = isLight ? "#131722" : "#d1d4dc";
    var muted = isLight ? "#64748b" : "#787b86";
    var hoverBg = isLight ? "rgba(41, 98, 255, 0.09)" : "rgba(41, 98, 255, 0.2)";
    var sepBg = isLight ? "rgba(15, 23, 42, 0.08)" : "rgba(148, 163, 184, 0.14)";

    var menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.style.cssText = [
      "position:fixed",
      "z-index:2147483647",
      "min-width:210px",
      "padding:6px",
      "border-radius:10px",
      "background:" + bg,
      "color:" + fg,
      "border:1px solid " + border,
      "box-shadow:0 12px 32px rgba(0,0,0,0.32)",
      "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI','Microsoft YaHei UI',sans-serif",
      "font-size:13px",
      "line-height:1.4",
      "user-select:none",
    ].join(";");

    function addItem(label, shortcut, onClick) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.setAttribute("role", "menuitem");
      btn.style.cssText = [
        "display:flex",
        "align-items:center",
        "justify-content:space-between",
        "gap:18px",
        "width:100%",
        "padding:7px 10px",
        "border:none",
        "border-radius:6px",
        "background:transparent",
        "color:" + fg,
        "font:inherit",
        "text-align:left",
        "cursor:pointer",
      ].join(";");

      var left = document.createElement("span");
      left.textContent = label;
      btn.appendChild(left);

      if (shortcut) {
        var right = document.createElement("span");
        right.textContent = shortcut;
        right.style.cssText = "font-size:11px;color:" + muted + ";";
        btn.appendChild(right);
      }

      btn.addEventListener("mouseenter", function () {
        btn.style.background = hoverBg;
      });
      btn.addEventListener("mouseleave", function () {
        btn.style.background = "transparent";
      });
      btn.addEventListener("click", function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        removeContextMenu();
        onClick();
      });
      menu.appendChild(btn);
    }

    function addSeparator() {
      var sep = document.createElement("div");
      sep.style.cssText = "height:1px;margin:5px 4px;background:" + sepBg + ";";
      menu.appendChild(sep);
    }

    if (selectedText) {
      addItem("复制选中内容", "Ctrl+C", function () {
        copyText(selectedText);
      });
      addSeparator();
    }

    addItem("强制刷新（绕过缓存）", "Ctrl+Shift+R", function () {
      forceReload();
    });
    addItem("返回看板首页", "", function () {
      window.location.replace(APP_HOME);
    });
    addSeparator();
    addItem("后退", "Alt+←", function () {
      window.history.back();
    });
    addItem("前进", "Alt+→", function () {
      window.history.forward();
    });

    menu.style.left = "0px";
    menu.style.top = "0px";
    document.body.appendChild(menu);

    var rect = menu.getBoundingClientRect();
    var leftPos = Math.min(x, Math.max(8, window.innerWidth - rect.width - 8));
    var topPos = Math.min(y, Math.max(8, window.innerHeight - rect.height - 8));
    menu.style.left = leftPos + "px";
    menu.style.top = topPos + "px";
    menuEl = menu;
  }

  document.addEventListener(
    "contextmenu",
    function (event) {
      if (!isAppHost()) return;
      if (isEditableTarget(event.target)) return;
      event.preventDefault();
      var sel = window.getSelection ? window.getSelection().toString().trim() : "";
      buildContextMenu(event.clientX, event.clientY, sel);
    },
    true
  );

  document.addEventListener(
    "keydown",
    function (event) {
      if (event.key === "Escape") {
        removeContextMenu();
        return;
      }
      if (!isAppHost()) return;
      var key = event.key.toLowerCase();
      var isRefresh =
        event.key === "F5" ||
        ((event.ctrlKey || event.metaKey) && key === "r");
      if (isRefresh) {
        event.preventDefault();
        removeContextMenu();
        forceReload();
      }
    },
    true
  );

  window.addEventListener("mousedown", function (event) {
    if (menuEl && !menuEl.contains(event.target)) {
      removeContextMenu();
    }
  });
  window.addEventListener("blur", removeContextMenu);
  window.addEventListener("resize", removeContextMenu);
  window.addEventListener("scroll", removeContextMenu, true);
})();
"##;

/// Exclude `StateFlags::VISIBLE` so hiding to tray and exiting never makes the
/// window invisible on the next launch.
fn window_state_flags() -> StateFlags {
    StateFlags::all() & !StateFlags::VISIBLE
}

/// Returns `true` when `url` is allowed to load inside the desktop WebView
/// (local splash protocol, MGETF GitHub Pages host, or TradingView live chart iframes).
pub fn is_allowed_navigation(url: &Url) -> bool {
    match url.scheme() {
        "tauri" | "about" | "blob" => true,
        "http" | "https" => {
            let Some(host) = url.host_str().map(str::to_ascii_lowercase) else {
                return false;
            };
            if host == "tauri.localhost" || host == APP_HOST {
                return true;
            }
            if url.scheme() == "https"
                && (host == "tradingview.com"
                    || host.ends_with(".tradingview.com")
                    || host == "tradingview-widget.com"
                    || host.ends_with(".tradingview-widget.com"))
            {
                return true;
            }
            false
        }
        _ => false,
    }
}

/// Only open `http://` and `https://` URLs via the system browser.
pub fn is_external_http_url(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https")
}

/// Checks whether a window rectangle has a usable, grabbable intersection with at
/// least one connected monitor and is not parked at Windows' off-screen minimized sentinel.
pub fn is_rect_visible_on_monitors(
    win_x: i32,
    win_y: i32,
    win_w: u32,
    win_h: u32,
    monitors: &[(i32, i32, u32, u32)],
) -> bool {
    if win_w < 400 || win_h < 300 {
        return false;
    }
    if win_x <= -30_000 || win_y <= -30_000 {
        return false;
    }
    if monitors.is_empty() {
        return true;
    }

    let win_x1 = i64::from(win_x);
    let win_y1 = i64::from(win_y);
    let win_x2 = win_x1 + i64::from(win_w);
    let win_y2 = win_y1 + i64::from(win_h);

    monitors.iter().any(|&(mx, my, mw, mh)| {
        let mon_x1 = i64::from(mx);
        let mon_y1 = i64::from(my);
        let mon_x2 = mon_x1 + i64::from(mw);
        let mon_y2 = mon_y1 + i64::from(mh);

        let overlap_w = win_x2.min(mon_x2) - win_x1.max(mon_x1);
        let overlap_h = win_y2.min(mon_y2) - win_y1.max(mon_y1);
        let titlebar_reachable = win_y1 >= mon_y1 - 16 && win_y1 <= mon_y2 - 48;

        overlap_w >= 120 && overlap_h >= 60 && titlebar_reachable
    })
}

fn ensure_window_visible_on_monitors(window: &WebviewWindow) {
    if window.is_minimized().unwrap_or(false) {
        let _ = window.unminimize();
    }

    let monitors: Vec<(i32, i32, u32, u32)> = window
        .available_monitors()
        .unwrap_or_default()
        .into_iter()
        .map(|m| {
            let pos = m.position();
            let size = m.size();
            (pos.x, pos.y, size.width, size.height)
        })
        .collect();

    if monitors.is_empty() {
        return;
    }

    let (pos_ok, size_ok) = (window.outer_position(), window.outer_size());
    let visible = match (pos_ok, size_ok) {
        (Ok(pos), Ok(size)) => {
            is_rect_visible_on_monitors(pos.x, pos.y, size.width, size.height, &monitors)
        }
        _ => false,
    };

    if !visible {
        if window.is_maximized().unwrap_or(false) {
            let _ = window.unmaximize();
        }
        let needs_resize = window
            .outer_size()
            .map(|s| s.width < 400 || s.height < 300)
            .unwrap_or(true);
        if needs_resize {
            let _ = window.set_size(LogicalSize::new(DEFAULT_WIDTH, DEFAULT_HEIGHT));
        }
        let _ = window.center();
    }
}

fn restore_and_focus_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        ensure_window_visible_on_monitors(&window);
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn save_state_if_visible(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let is_visible = window.is_visible().unwrap_or(false);
        let is_minimized = window.is_minimized().unwrap_or(false);
        if is_visible && !is_minimized {
            let _ = app.save_window_state(window_state_flags());
        }
    }
}

fn force_reload_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(MAIN_WINDOW_LABEL) {
        let is_on_app_host = window
            .url()
            .ok()
            .and_then(|u| u.host_str().map(|h| h.eq_ignore_ascii_case(APP_HOST)))
            .unwrap_or(false);

        if is_on_app_host {
            let _ = window.eval(
                "if (typeof window.__mgetfForceReload === 'function') { window.__mgetfForceReload(); } else { window.location.reload(); }",
            );
        } else {
            let ts = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            if let Ok(target) = Url::parse(&format!("{APP_URL}?_mgetf_reload={ts}")) {
                let _ = window.navigate(target);
            }
        }
    }
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let show_item = MenuItem::with_id(app, MENU_SHOW, "显示主窗口", true, None::<&str>)?;
    let reload_item = MenuItem::with_id(
        app,
        MENU_FORCE_RELOAD,
        "强制刷新数据（绕过缓存）",
        true,
        None::<&str>,
    )?;
    let open_browser_item = MenuItem::with_id(
        app,
        MENU_OPEN_BROWSER,
        "在系统浏览器中打开",
        true,
        None::<&str>,
    )?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit_item = MenuItem::with_id(app, MENU_QUIT, "退出 MGETF", true, None::<&str>)?;

    let menu = Menu::with_items(
        app,
        &[
            &show_item,
            &reload_item,
            &open_browser_item,
            &separator,
            &quit_item,
        ],
    )?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .tooltip(WINDOW_TITLE)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            MENU_SHOW => restore_and_focus_main_window(app),
            MENU_FORCE_RELOAD => {
                restore_and_focus_main_window(app);
                force_reload_main_window(app);
            }
            MENU_OPEN_BROWSER => {
                let _ = app.opener().open_url(APP_URL, None::<&str>);
            }
            MENU_QUIT => {
                save_state_if_visible(app);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                restore_and_focus_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        builder = builder.icon(icon);
    }

    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            restore_and_focus_main_window(app);
        }))
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .plugin(
            tauri_plugin_window_state::Builder::default()
                .with_state_flags(window_state_flags())
                .build(),
        )
        .setup(|app| {
            let nav_handle = app.handle().clone();
            let new_window_handle = app.handle().clone();

            let main_window = WebviewWindowBuilder::new(
                app,
                MAIN_WINDOW_LABEL,
                WebviewUrl::App("index.html".into()),
            )
            .title(WINDOW_TITLE)
            .inner_size(DEFAULT_WIDTH, DEFAULT_HEIGHT)
            .min_inner_size(MIN_WIDTH, MIN_HEIGHT)
            .center()
            .visible(false)
            .theme(Some(Theme::Dark))
            .background_color(Color(19, 23, 34, 255))
            .initialization_script(REMOTE_SHELL_INIT_SCRIPT)
            .on_navigation(move |url| {
                if is_allowed_navigation(url) {
                    return true;
                }
                if is_external_http_url(url) {
                    let _ = nav_handle.opener().open_url(url.as_str(), None::<&str>);
                }
                false
            })
            .on_new_window(move |url, _features| {
                if is_external_http_url(&url) {
                    let _ = new_window_handle
                        .opener()
                        .open_url(url.as_str(), None::<&str>);
                }
                NewWindowResponse::Deny
            })
            .build()?;

            // Restore size/position/maximized state (excluding VISIBLE) and clamp onto visible monitors.
            let _ = main_window.restore_state(window_state_flags());
            ensure_window_visible_on_monitors(&main_window);
            let _ = main_window.show();
            let _ = main_window.set_focus();

            let close_window = main_window.clone();
            main_window.on_window_event(move |event| {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    save_state_if_visible(close_window.app_handle());
                    let _ = close_window.hide();
                }
            });

            setup_tray(app)?;

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running MGETF desktop application");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_app_origin_local_protocols_and_tradingview_iframes() {
        let allowed = [
            "tauri://localhost/index.html",
            "http://tauri.localhost/index.html",
            "https://tauri.localhost/index.html",
            "about:blank",
            "about:srcdoc",
            "blob:https://junz8823-byte.github.io/1234",
            "https://junz8823-byte.github.io/MGETF/",
            "https://junz8823-byte.github.io/MGETF/?tab=macro",
            "https://tradingview.com/chart/",
            "https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js",
            "https://s.tradingview.com/widgetembed/?symbol=AMEX%3ASPY",
            "https://cn.tradingview.com/chart/?symbol=AMEX%3ASPY",
            "https://www.tradingview-widget.com/embed-widget/advanced-chart/",
        ];
        for raw in allowed {
            let url = Url::parse(raw).expect("valid url");
            assert!(is_allowed_navigation(&url), "expected allowed: {raw}");
        }
    }

    #[test]
    fn blocks_external_sites_and_lookalike_domains() {
        let blocked = [
            "https://finance.yahoo.com/news/test",
            "https://www.cnbc.com/2026/01/01/markets.html",
            "https://junz8823-byte.github.io.evil.com/MGETF/",
            "https://evil-tradingview.com/",
            "https://tradingview.com.evil.net/",
            "http://s.tradingview.com/widgetembed/",
            "file:///C:/Windows/System32/calc.exe",
            "javascript:alert(1)",
        ];
        for raw in blocked {
            let url = Url::parse(raw).expect("valid url");
            assert!(!is_allowed_navigation(&url), "expected blocked: {raw}");
        }
    }

    #[test]
    fn external_http_url_filters_non_web_schemes() {
        assert!(is_external_http_url(
            &Url::parse("https://cn.tradingview.com/chart/?symbol=SPY").unwrap()
        ));
        assert!(is_external_http_url(
            &Url::parse("http://example.com/news").unwrap()
        ));
        assert!(!is_external_http_url(
            &Url::parse("file:///C:/Windows/win.ini").unwrap()
        ));
        assert!(!is_external_http_url(
            &Url::parse("javascript:alert(1)").unwrap()
        ));
    }

    #[test]
    fn validates_window_bounds_across_monitors() {
        let single = [(0, 0, 1920, 1080)];
        assert!(is_rect_visible_on_monitors(100, 100, 1440, 900, &single));
        // Windows minimized sentinel (-32000, -32000) must be rejected
        assert!(!is_rect_visible_on_monitors(
            -32000, -32000, 1440, 900, &single
        ));
        // Disconnected second monitor to the right
        assert!(!is_rect_visible_on_monitors(2000, 100, 1440, 900, &single));
        // Titlebar pushed off bottom of screen
        assert!(!is_rect_visible_on_monitors(100, 1060, 1440, 900, &single));
        // Degenerate zero/tiny size
        assert!(!is_rect_visible_on_monitors(100, 100, 160, 40, &single));

        // Dual monitor setup: secondary monitor on left (-1920..0)
        let dual = [(-1920, 0, 1920, 1080), (0, 0, 1920, 1080)];
        assert!(is_rect_visible_on_monitors(-1700, 80, 1440, 900, &dual));
    }
}
