#![windows_subsystem = "windows"]

mod sqlite;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use sqlite::SqliteConnection;
use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::Command;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const HOST: &str = "127.0.0.1";
const PORT: u16 = 5173;

struct StaticAsset {
    path: &'static str,
    mime: &'static str,
    bytes: &'static [u8],
}

const ASSETS: &[StaticAsset] = &[
    StaticAsset {
        path: "/",
        mime: "text/html; charset=utf-8",
        bytes: include_bytes!("../web/index.html"),
    },
    StaticAsset {
        path: "/index.html",
        mime: "text/html; charset=utf-8",
        bytes: include_bytes!("../web/index.html"),
    },
    StaticAsset {
        path: "/favicon.ico",
        mime: "image/x-icon",
        bytes: include_bytes!("../web/favicon.ico"),
    },
    StaticAsset {
        path: "/favicon.svg",
        mime: "image/svg+xml",
        bytes: include_bytes!("../web/favicon.svg"),
    },
    StaticAsset {
        path: "/assets/apple-touch-icon.png",
        mime: "image/png",
        bytes: include_bytes!("../web/assets/apple-touch-icon.png"),
    },
    StaticAsset {
        path: "/assets/synapsys-isotipo.svg",
        mime: "image/svg+xml",
        bytes: include_bytes!("../web/assets/synapsys-isotipo.svg"),
    },
    StaticAsset {
        path: "/css/styles.css",
        mime: "text/css; charset=utf-8",
        bytes: include_bytes!("../web/css/styles.css"),
    },
    StaticAsset {
        path: "/js/app.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/app.js"),
    },
    StaticAsset {
        path: "/js/config.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/config.js"),
    },
    StaticAsset {
        path: "/js/excel-parser.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/excel-parser.js"),
    },
    StaticAsset {
        path: "/js/local-db.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/local-db.js"),
    },
    StaticAsset {
        path: "/js/minedu-bridge.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/minedu-bridge.js"),
    },
    StaticAsset {
        path: "/js/supabase-client.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/supabase-client.js"),
    },
    StaticAsset {
        path: "/js/supabase-connection.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/supabase-connection.js"),
    },
    StaticAsset {
        path: "/js/vendor/xlsx.bundle.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/vendor/xlsx.bundle.js"),
    },
    StaticAsset {
        path: "/js/vendor/jszip.min.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/vendor/jszip.min.js"),
    },
    StaticAsset {
        path: "/js/vendor/supabase.js",
        mime: "application/javascript; charset=utf-8",
        bytes: include_bytes!("../web/js/vendor/supabase.js"),
    },
];

#[derive(Serialize)]
struct UserPublic {
    id: String,
    nombre: String,
    usuario: String,
    rol: String,
    mode: &'static str,
}

#[derive(Deserialize)]
struct LoginRequest {
    usuario: String,
    password: String,
}

#[derive(Deserialize)]
struct CreateUserRequest {
    nombre: String,
    usuario: String,
    password: String,
    rol: String,
}

#[derive(Deserialize)]
struct SaveCoursesRequest {
    #[serde(rename = "userId")]
    user_id: String,
    courses: serde_json::Value,
}

fn hash_password(password: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(password.as_bytes());
    let result = hasher.finalize();
    result.iter().map(|b| format!("{b:02x}")).collect()
}

fn now_iso_millis() -> String {
    let ms = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    format!("{ms}")
}

fn get_db_path() -> PathBuf {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            return dir.join("synapsys_minedu.db");
        }
    }
    PathBuf::from("synapsys_minedu.db")
}

fn init_database(db_path: &PathBuf) -> Result<SqliteConnection, String> {
    let conn = SqliteConnection::open(db_path)?;
    conn.execute_batch(
        "
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            nombre TEXT NOT NULL,
            usuario TEXT UNIQUE NOT NULL COLLATE NOCASE,
            password_hash TEXT NOT NULL,
            rol TEXT NOT NULL CHECK (rol IN ('admin', 'docente'))
        );
        CREATE TABLE IF NOT EXISTS courses_data (
            user_id TEXT PRIMARY KEY,
            courses_json TEXT NOT NULL DEFAULT '[]',
            updated_at TEXT NOT NULL
        );
        ",
    )?;

    let count = conn.query_i64("SELECT COUNT(*) FROM users", &[])?;
    if count == 0 {
        let admin_hash = hash_password("admin123");
        let docente_hash = hash_password("docente123");
        conn.execute(
            "INSERT INTO users (id, nombre, usuario, password_hash, rol) VALUES (?1, ?2, ?3, ?4, ?5)",
            &["local-admin-1", "Administrador General", "admin", &admin_hash, "admin"],
        )?;
        conn.execute(
            "INSERT INTO users (id, nombre, usuario, password_hash, rol) VALUES (?1, ?2, ?3, ?4, ?5)",
            &["local-docente-1", "Docente Demo Bolivia", "docente", &docente_hash, "docente"],
        )?;
    }

    Ok(conn)
}

fn find_asset(clean_path: &str) -> Option<&'static StaticAsset> {
    ASSETS.iter().find(|a| a.path == clean_path)
}

fn get_query_param<'a>(query: &'a str, key: &str) -> Option<String> {
    for pair in query.split('&') {
        let mut it = pair.splitn(2, '=');
        if let (Some(k), Some(v)) = (it.next(), it.next()) {
            if k == key {
                return Some(url_decode(v));
            }
        }
    }
    None
}

fn url_decode(s: &str) -> String {
    let mut out = Vec::with_capacity(s.len());
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        } else if bytes[i] == b'+' {
            out.push(b' ');
            i += 1;
            continue;
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).to_string()
}

fn read_http_request(stream: &mut TcpStream) -> Option<(String, String, Vec<u8>)> {
    let mut raw = Vec::with_capacity(8192);
    let mut buf = [0u8; 4096];

    let header_end = loop {
        let n = stream.read(&mut buf).ok()?;
        if n == 0 {
            return None;
        }
        raw.extend_from_slice(&buf[..n]);
        if let Some(pos) = raw.windows(4).position(|w| w == b"\r\n\r\n") {
            break pos + 4;
        }
        if raw.len() > 65_536 {
            return None;
        }
    };

    let header_str = String::from_utf8_lossy(&raw[..header_end]);
    let first_line = header_str.lines().next()?;
    let mut parts = first_line.split_whitespace();
    let method = parts.next()?.to_string();
    let target = parts.next().unwrap_or("/").to_string();

    let mut content_length: usize = 0;
    for line in header_str.lines().skip(1) {
        if let Some((name, val)) = line.split_once(':') {
            if name.trim().eq_ignore_ascii_case("content-length") {
                content_length = val.trim().parse::<usize>().unwrap_or(0);
            }
        }
    }

    let mut body = raw[header_end..].to_vec();
    while body.len() < content_length {
        let n = stream.read(&mut buf).ok()?;
        if n == 0 {
            break;
        }
        body.extend_from_slice(&buf[..n]);
    }
    body.truncate(content_length);

    Some((method, target, body))
}

fn write_json(stream: &mut TcpStream, status: &str, value: &serde_json::Value) {
    let body = serde_json::to_vec(value).unwrap_or_else(|_| b"{}".to_vec());
    let header = format!(
        "HTTP/1.1 {status}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        body.len()
    );
    let _ = stream.write_all(header.as_bytes());
    let _ = stream.write_all(&body);
    let _ = stream.flush();
}

fn handle_api(
    method: &str,
    clean_path: &str,
    query: &str,
    body: &[u8],
    db: &Arc<Mutex<SqliteConnection>>,
    stream: &mut TcpStream,
) {
    match (method, clean_path) {
        ("GET", "/api/health") => {
            write_json(
                stream,
                "200 OK",
                &serde_json::json!({ "ok": true, "engine": "sqlite" }),
            );
        }
        ("POST", "/api/login") => {
            let Ok(req) = serde_json::from_slice::<LoginRequest>(body) else {
                write_json(
                    stream,
                    "400 Bad Request",
                    &serde_json::json!({ "ok": false, "message": "Datos inválidos." }),
                );
                return;
            };
            if req.usuario.trim().chars().any(|c| c.is_uppercase())
                || req.password.chars().any(|c| c.is_uppercase())
            {
                write_json(
                    stream,
                    "400 Bad Request",
                    &serde_json::json!({ "ok": false, "message": "El usuario y la contraseña deben estar siempre en minúsculas." }),
                );
                return;
            }
            let conn = db.lock().unwrap();
            let hashed = hash_password(&req.password);
            let rows = conn
                .query_rows(
                    "SELECT id, nombre, usuario, rol FROM users WHERE usuario = ?1 AND password_hash = ?2",
                    &[req.usuario.trim(), &hashed],
                    4,
                )
                .unwrap_or_default();
            if let Some(r) = rows.into_iter().next() {
                let user = UserPublic {
                    id: r[0].clone(),
                    nombre: r[1].clone(),
                    usuario: r[2].clone(),
                    rol: r[3].clone(),
                    mode: "sqlite",
                };
                write_json(
                    stream,
                    "200 OK",
                    &serde_json::json!({ "ok": true, "user": user }),
                );
            } else {
                write_json(
                    stream,
                    "401 Unauthorized",
                    &serde_json::json!({ "ok": false, "message": "Usuario o contraseña incorrectos." }),
                );
            }
        }
        ("GET", "/api/users") => {
            let conn = db.lock().unwrap();
            let rows = match conn.query_rows(
                "SELECT id, nombre, usuario, rol FROM users ORDER BY nombre ASC",
                &[],
                4,
            ) {
                Ok(r) => r,
                Err(e) => {
                    write_json(
                        stream,
                        "500 Internal Server Error",
                        &serde_json::json!({ "ok": false, "message": e }),
                    );
                    return;
                }
            };
            let users: Vec<UserPublic> = rows
                .into_iter()
                .map(|r| UserPublic {
                    id: r[0].clone(),
                    nombre: r[1].clone(),
                    usuario: r[2].clone(),
                    rol: r[3].clone(),
                    mode: "sqlite",
                })
                .collect();
            write_json(stream, "200 OK", &serde_json::json!({ "ok": true, "users": users }));
        }
        ("POST", "/api/users") => {
            let Ok(req) = serde_json::from_slice::<CreateUserRequest>(body) else {
                write_json(
                    stream,
                    "400 Bad Request",
                    &serde_json::json!({ "ok": false, "message": "Datos inválidos." }),
                );
                return;
            };
            if req.usuario.trim().chars().any(|c| c.is_uppercase())
                || req.password.chars().any(|c| c.is_uppercase())
            {
                write_json(
                    stream,
                    "400 Bad Request",
                    &serde_json::json!({ "ok": false, "message": "El usuario y la contraseña deben estar siempre en minúsculas." }),
                );
                return;
            }
            let rol = if req.rol == "admin" { "admin" } else { "docente" };
            let id = format!("sqlite-{}", now_iso_millis());
            let hashed = hash_password(&req.password);
            let conn = db.lock().unwrap();
            match conn.execute(
                "INSERT INTO users (id, nombre, usuario, password_hash, rol) VALUES (?1, ?2, ?3, ?4, ?5)",
                &[&id, req.nombre.trim(), req.usuario.trim(), &hashed, rol],
            ) {
                Ok(_) => write_json(stream, "200 OK", &serde_json::json!({ "ok": true })),
                Err(_) => write_json(
                    stream,
                    "409 Conflict",
                    &serde_json::json!({ "ok": false, "message": "Ese usuario ya existe." }),
                ),
            }
        }
        ("DELETE", "/api/users") => {
            let Some(user_id) = get_query_param(query, "id") else {
                write_json(
                    stream,
                    "400 Bad Request",
                    &serde_json::json!({ "ok": false, "message": "Falta id de usuario." }),
                );
                return;
            };
            let conn = db.lock().unwrap();
            let _ = conn.execute("DELETE FROM users WHERE id = ?1", &[&user_id]);
            write_json(stream, "200 OK", &serde_json::json!({ "ok": true }));
        }
        ("GET", "/api/courses") => {
            let Some(user_id) = get_query_param(query, "userId") else {
                write_json(
                    stream,
                    "400 Bad Request",
                    &serde_json::json!({ "ok": false, "message": "Falta userId." }),
                );
                return;
            };
            let conn = db.lock().unwrap();
            let rows = conn
                .query_rows(
                    "SELECT courses_json, updated_at FROM courses_data WHERE user_id = ?1",
                    &[&user_id],
                    2,
                )
                .unwrap_or_default();
            if let Some(r) = rows.into_iter().next() {
                let courses: serde_json::Value =
                    serde_json::from_str(&r[0]).unwrap_or_else(|_| serde_json::json!([]));
                write_json(
                    stream,
                    "200 OK",
                    &serde_json::json!({ "ok": true, "courses": courses, "updatedAt": r[1] }),
                );
            } else {
                write_json(
                    stream,
                    "200 OK",
                    &serde_json::json!({ "ok": true, "courses": [], "updatedAt": null }),
                );
            }
        }
        ("POST", "/api/courses") => {
            let Ok(req) = serde_json::from_slice::<SaveCoursesRequest>(body) else {
                write_json(
                    stream,
                    "400 Bad Request",
                    &serde_json::json!({ "ok": false, "message": "JSON de cursos inválido." }),
                );
                return;
            };
            let courses_json = serde_json::to_string(&req.courses).unwrap_or_else(|_| "[]".into());
            let updated_at = now_iso_millis();
            let conn = db.lock().unwrap();
            match conn.execute(
                "INSERT INTO courses_data (user_id, courses_json, updated_at)
                 VALUES (?1, ?2, ?3)
                 ON CONFLICT(user_id) DO UPDATE SET courses_json = excluded.courses_json, updated_at = excluded.updated_at",
                &[&req.user_id, &courses_json, &updated_at],
            ) {
                Ok(_) => write_json(
                    stream,
                    "200 OK",
                    &serde_json::json!({ "ok": true, "updatedAt": updated_at }),
                ),
                Err(e) => write_json(
                    stream,
                    "500 Internal Server Error",
                    &serde_json::json!({ "ok": false, "message": e }),
                ),
            }
        }
        _ => {
            write_json(
                stream,
                "404 Not Found",
                &serde_json::json!({ "ok": false, "message": "Endpoint no encontrado." }),
            );
        }
    }
}

fn handle_client(mut stream: TcpStream, db: Arc<Mutex<SqliteConnection>>) {
    let Some((method, target, body)) = read_http_request(&mut stream) else {
        return;
    };

    let (clean_path, query) = target.split_once('?').unwrap_or((&target, ""));

    if clean_path.starts_with("/api/") {
        handle_api(&method, clean_path, query, &body, &db, &mut stream);
        return;
    }

    if method != "GET" && method != "HEAD" {
        let resp = "HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n";
        let _ = stream.write_all(resp.as_bytes());
        return;
    }

    if let Some(asset) = find_asset(clean_path) {
        let header = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: no-cache\r\nConnection: close\r\n\r\n",
            asset.mime,
            asset.bytes.len()
        );
        if stream.write_all(header.as_bytes()).is_ok() && method == "GET" {
            let _ = stream.write_all(asset.bytes);
        }
    } else {
        let body = b"404 Not Found";
        let header = format!(
            "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
            body.len()
        );
        let _ = stream.write_all(header.as_bytes());
        if method == "GET" {
            let _ = stream.write_all(body);
        }
    }
    let _ = stream.flush();
}

fn open_in_chrome(url: &str) {
    #[cfg(target_os = "windows")]
    {
        let mut candidates: Vec<PathBuf> = vec![
            PathBuf::from(r"C:\Program Files\Google\Chrome\Application\chrome.exe"),
            PathBuf::from(r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe"),
        ];
        if let Ok(local_app_data) = std::env::var("LOCALAPPDATA") {
            candidates.push(
                PathBuf::from(local_app_data)
                    .join("Google")
                    .join("Chrome")
                    .join("Application")
                    .join("chrome.exe"),
            );
        }

        for chrome in candidates {
            if chrome.exists() && Command::new(&chrome).arg(url).spawn().is_ok() {
                return;
            }
        }
        let _ = Command::new("cmd").args(["/C", "start", "", url]).spawn();
    }

    #[cfg(target_os = "macos")]
    {
        if Command::new("open")
            .args(["-a", "Google Chrome", url])
            .spawn()
            .is_err()
        {
            let _ = Command::new("open").arg(url).spawn();
        }
    }

    #[cfg(target_os = "linux")]
    {
        if Command::new("google-chrome").arg(url).spawn().is_err() {
            let _ = Command::new("xdg-open").arg(url).spawn();
        }
    }
}

fn serve_listener(listener: TcpListener, db: Arc<Mutex<SqliteConnection>>) {
    for stream in listener.incoming().flatten() {
        let db_ref = Arc::clone(&db);
        thread::spawn(move || handle_client(stream, db_ref));
    }
}

fn main() {
    let no_browser = std::env::args().any(|a| a == "--no-browser");
    let url = format!("http://{HOST}:{PORT}");
    let addr_v4 = format!("{HOST}:{PORT}");

    let listener_v4 = match TcpListener::bind(&addr_v4) {
        Ok(l) => l,
        Err(_) => {
            println!("SynapSys MINEDU ya esta ejecutandose en {url}");
            if !no_browser {
                open_in_chrome(&url);
            }
            return;
        }
    };

    let db_path = get_db_path();
    let conn = init_database(&db_path).expect("No se pudo inicializar la base de datos SQLite");
    let db = Arc::new(Mutex::new(conn));

    if let Ok(listener_v6) = TcpListener::bind(format!("[::1]:{PORT}")) {
        let db_v6 = Arc::clone(&db);
        thread::spawn(move || serve_listener(listener_v6, db_v6));
    }

    println!("=========================================================");
    println!("  SynapSys MINEDU (SQLite Offline) en: {url}");
    println!("  Base de datos: {}", db_path.display());
    println!("  Compatible con Plugin Chrome MINEDU (SIGED)");
    println!("  No cierres esta ventana mientras uses la aplicacion.");
    println!("=========================================================");

    if !no_browser {
        thread::spawn(move || {
            thread::sleep(Duration::from_millis(250));
            open_in_chrome(&url);
        });
    }

    serve_listener(listener_v4, db);
}
