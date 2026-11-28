use std::ffi::{c_char, c_int, c_void, CStr, CString};
use std::path::Path;
use std::ptr;

const SQLITE_OK: c_int = 0;
const SQLITE_ROW: c_int = 100;
const SQLITE_DONE: c_int = 101;
const SQLITE_TRANSIENT: isize = -1;

type HModule = *mut c_void;
type Sqlite3Db = *mut c_void;
type Sqlite3Stmt = *mut c_void;

type FnOpen = unsafe extern "C" fn(*const c_char, *mut Sqlite3Db) -> c_int;
type FnClose = unsafe extern "C" fn(Sqlite3Db) -> c_int;
type FnExec = unsafe extern "C" fn(
    Sqlite3Db,
    *const c_char,
    *const c_void,
    *mut c_void,
    *mut *mut c_char,
) -> c_int;
type FnPrepareV2 = unsafe extern "C" fn(
    Sqlite3Db,
    *const c_char,
    c_int,
    *mut Sqlite3Stmt,
    *mut *const c_char,
) -> c_int;
type FnBindText = unsafe extern "C" fn(
    Sqlite3Stmt,
    c_int,
    *const c_char,
    c_int,
    isize,
) -> c_int;
type FnStep = unsafe extern "C" fn(Sqlite3Stmt) -> c_int;
type FnColumnText = unsafe extern "C" fn(Sqlite3Stmt, c_int) -> *const u8;
type FnColumnInt64 = unsafe extern "C" fn(Sqlite3Stmt, c_int) -> i64;
type FnFinalize = unsafe extern "C" fn(Sqlite3Stmt) -> c_int;
type FnErrmsg = unsafe extern "C" fn(Sqlite3Db) -> *const c_char;
type FnFree = unsafe extern "C" fn(*mut c_void);

#[link(name = "kernel32")]
extern "system" {
    fn LoadLibraryA(lp_lib_file_name: *const c_char) -> HModule;
    fn GetProcAddress(h_module: HModule, lp_proc_name: *const c_char) -> *const c_void;
}

struct SqliteApi {
    _module: HModule,
    open: FnOpen,
    close: FnClose,
    exec: FnExec,
    prepare_v2: FnPrepareV2,
    bind_text: FnBindText,
    step: FnStep,
    column_text: FnColumnText,
    column_int64: FnColumnInt64,
    finalize: FnFinalize,
    errmsg: FnErrmsg,
    free: FnFree,
}

unsafe fn load_sym<T>(module: HModule, name: &str) -> Result<T, String> {
    let cname = CString::new(name).map_err(|e| e.to_string())?;
    let ptr = GetProcAddress(module, cname.as_ptr());
    if ptr.is_null() {
        return Err(format!("Símbolo no encontrado en winsqlite3.dll: {name}"));
    }
    Ok(std::mem::transmute_copy(&ptr))
}

impl SqliteApi {
    fn load() -> Result<Self, String> {
        unsafe {
            let dll = CString::new("winsqlite3.dll").unwrap();
            let module = LoadLibraryA(dll.as_ptr());
            if module.is_null() {
                return Err("No se pudo cargar winsqlite3.dll del sistema Windows.".into());
            }
            Ok(Self {
                _module: module,
                open: load_sym(module, "sqlite3_open")?,
                close: load_sym(module, "sqlite3_close")?,
                exec: load_sym(module, "sqlite3_exec")?,
                prepare_v2: load_sym(module, "sqlite3_prepare_v2")?,
                bind_text: load_sym(module, "sqlite3_bind_text")?,
                step: load_sym(module, "sqlite3_step")?,
                column_text: load_sym(module, "sqlite3_column_text")?,
                column_int64: load_sym(module, "sqlite3_column_int64")?,
                finalize: load_sym(module, "sqlite3_finalize")?,
                errmsg: load_sym(module, "sqlite3_errmsg")?,
                free: load_sym(module, "sqlite3_free")?,
            })
        }
    }
}

pub struct SqliteConnection {
    api: SqliteApi,
    db: Sqlite3Db,
}

unsafe impl Send for SqliteConnection {}

impl SqliteConnection {
    pub fn open(path: &Path) -> Result<Self, String> {
        let api = SqliteApi::load()?;
        let path_str = path.to_str().ok_or("Ruta de base de datos inválida")?;
        let cpath = CString::new(path_str).map_err(|e| e.to_string())?;
        let mut db: Sqlite3Db = ptr::null_mut();
        let rc = unsafe { (api.open)(cpath.as_ptr(), &mut db) };
        if rc != SQLITE_OK || db.is_null() {
            return Err("No se pudo abrir la base de datos SQLite.".into());
        }
        Ok(Self { api, db })
    }

    fn last_error(&self) -> String {
        unsafe {
            let ptr = (self.api.errmsg)(self.db);
            if ptr.is_null() {
                "Error desconocido de SQLite".into()
            } else {
                CStr::from_ptr(ptr).to_string_lossy().into_owned()
            }
        }
    }

    pub fn execute_batch(&self, sql: &str) -> Result<(), String> {
        let csql = CString::new(sql).map_err(|e| e.to_string())?;
        let mut err_ptr: *mut c_char = ptr::null_mut();
        let rc = unsafe {
            (self.api.exec)(
                self.db,
                csql.as_ptr(),
                ptr::null(),
                ptr::null_mut(),
                &mut err_ptr,
            )
        };
        if rc != SQLITE_OK {
            let msg = if !err_ptr.is_null() {
                let s = unsafe { CStr::from_ptr(err_ptr).to_string_lossy().into_owned() };
                unsafe { (self.api.free)(err_ptr as *mut c_void) };
                s
            } else {
                self.last_error()
            };
            return Err(msg);
        }
        Ok(())
    }

    fn prepare(&self, sql: &str, params: &[&str]) -> Result<Sqlite3Stmt, String> {
        let csql = CString::new(sql).map_err(|e| e.to_string())?;
        let mut stmt: Sqlite3Stmt = ptr::null_mut();
        let rc = unsafe {
            (self.api.prepare_v2)(self.db, csql.as_ptr(), -1, &mut stmt, ptr::null_mut())
        };
        if rc != SQLITE_OK || stmt.is_null() {
            return Err(self.last_error());
        }
        for (idx, val) in params.iter().enumerate() {
            let bytes = val.as_bytes();
            let rc_bind = unsafe {
                (self.api.bind_text)(
                    stmt,
                    (idx + 1) as c_int,
                    bytes.as_ptr() as *const c_char,
                    bytes.len() as c_int,
                    SQLITE_TRANSIENT,
                )
            };
            if rc_bind != SQLITE_OK {
                unsafe { (self.api.finalize)(stmt) };
                return Err(self.last_error());
            }
        }
        Ok(stmt)
    }

    pub fn execute(&self, sql: &str, params: &[&str]) -> Result<(), String> {
        let stmt = self.prepare(sql, params)?;
        let rc = unsafe { (self.api.step)(stmt) };
        unsafe { (self.api.finalize)(stmt) };
        if rc != SQLITE_DONE && rc != SQLITE_ROW {
            return Err(self.last_error());
        }
        Ok(())
    }

    pub fn query_i64(&self, sql: &str, params: &[&str]) -> Result<i64, String> {
        let stmt = self.prepare(sql, params)?;
        let rc = unsafe { (self.api.step)(stmt) };
        let val = if rc == SQLITE_ROW {
            unsafe { (self.api.column_int64)(stmt, 0) }
        } else {
            0
        };
        unsafe { (self.api.finalize)(stmt) };
        if rc != SQLITE_ROW && rc != SQLITE_DONE {
            return Err(self.last_error());
        }
        Ok(val)
    }

    pub fn query_rows(
        &self,
        sql: &str,
        params: &[&str],
        cols: usize,
    ) -> Result<Vec<Vec<String>>, String> {
        let stmt = self.prepare(sql, params)?;
        let mut results = Vec::new();
        loop {
            let rc = unsafe { (self.api.step)(stmt) };
            if rc == SQLITE_ROW {
                let mut row = Vec::with_capacity(cols);
                for c in 0..cols {
                    let ptr = unsafe { (self.api.column_text)(stmt, c as c_int) };
                    if ptr.is_null() {
                        row.push(String::new());
                    } else {
                        let s = unsafe { CStr::from_ptr(ptr as *const c_char) }
                            .to_string_lossy()
                            .into_owned();
                        row.push(s);
                    }
                }
                results.push(row);
            } else if rc == SQLITE_DONE {
                break;
            } else {
                unsafe { (self.api.finalize)(stmt) };
                return Err(self.last_error());
            }
        }
        unsafe { (self.api.finalize)(stmt) };
        Ok(results)
    }
}

impl Drop for SqliteConnection {
    fn drop(&mut self) {
        if !self.db.is_null() {
            unsafe { (self.api.close)(self.db) };
        }
    }
}
