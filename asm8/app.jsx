const { useCallback, useEffect, useRef, useState } = React;
const TOKEN_KEY = "rbac_token";
const api = axios.create({ baseURL: window.ASM8_CONFIG.API_BASE, timeout: 25000 });

function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

api.interceptors.request.use((config) => {
  const token = getToken();
  if (config.url !== "/auth/tokens" && token) config.headers.Authorization = "Bearer " + token;
  return config;
});

api.interceptors.response.use((response) => response, (error) => {
  if (axios.isCancel(error)) throw error;
  const { status = 0, data } = error.response ?? {};
  const token = getToken();
  const authorization = error.config?.headers?.Authorization;
  const currentRequest = error.config?.url !== "/auth/tokens"
    && (token ? authorization === "Bearer " + token : !authorization);
  if (currentRequest && status === 401) {
    sessionStorage.removeItem(TOKEN_KEY);
    window.dispatchEvent(new Event("rbac:expired"));
  }
  if (token && currentRequest && status === 403 && error.config.url !== "/me") {
    window.dispatchEvent(new Event("rbac:refresh"));
  }
  throw {
    status,
    code: data?.error?.code,
    details: data?.error?.details ?? [],
    message: data?.error?.message ?? (status
      ? "Yêu cầu thất bại (HTTP " + status + ")."
      : "Không kết nối được máy chủ. Hãy thử lại."),
  };
});

const can = (me, permission) => me.permissions.includes(permission);
const userPath = (id) => "/users/" + id;
const rolePath = (id) => "/roles/" + id;
const roleNames = { users: "Người dùng", roles: "Vai trò", permissions: "Quyền" };
const emailPattern = /^\S+@\S+\.\S+$/;
const phonePattern = /^\+[1-9]\d{7,14}$/;
const passwordPattern = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

function App() {
  const [me, setMe] = useState(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [tab, setTab] = useState("users");
  const [toast, setToast] = useState(null);
  const timer = useRef(null);
  const refresh = useRef(null);

  const notify = useCallback((message, success = false) => {
    clearTimeout(timer.current);
    setToast({ message, success });
    timer.current = setTimeout(() => setToast(null), 4000);
  }, []);

  const loadMe = useCallback(async () => {
    const token = getToken();
    if (!token) return;
    if (refresh.current?.token === token) return refresh.current.pending;

    const pending = api.get("/me");
    refresh.current = { token, pending };
    try {
      const { data } = await pending;
      if (getToken() === token) setMe(data);
    } finally {
      if (refresh.current?.pending === pending) refresh.current = null;
    }
  }, []);

  useEffect(() => {
    const expire = () => {
      setMe(null);
      notify("Phiên đăng nhập đã hết hạn.");
    };
    const sync = async () => {
      try {
        await loadMe();
      } catch (error) {
        if (error.status !== 401) notify(error.message);
      }
    };
    const initialize = async () => {
      try {
        await loadMe();
      } catch (error) {
        if (error.status !== 401) notify(error.message);
      } finally {
        setChecking(false);
      }
    };
    window.addEventListener("rbac:expired", expire);
    window.addEventListener("rbac:refresh", sync);
    void initialize();
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("rbac:expired", expire);
      window.removeEventListener("rbac:refresh", sync);
    };
  }, [loadMe, notify]);

  const signIn = async (email, password) => {
    const { data } = await api.post("/auth/tokens", { grantType: "password", email, password });
    sessionStorage.setItem(TOKEN_KEY, data.accessToken);
    try {
      setTab("users");
      await loadMe();
    } catch (error) {
      sessionStorage.removeItem(TOKEN_KEY);
      throw error;
    }
  };

  const tabs = me && [
    can(me, "users:read") && ["users", "Người dùng"],
    can(me, "roles:read") && ["roles", "Vai trò"],
    ["profile", "Hồ sơ của tôi"],
  ].filter(Boolean);
  const active = tabs && (tabs.some(([id]) => id === tab) ? tab : tabs[0][0]);

  return <>
    {checking ? <p className="checking" role="status">Đang kiểm tra phiên…</p>
      : !me ? <Login onSignIn={signIn}/>
      : <>
        <header className="masthead">
          <div className="shell identity">
            <div><h1>Quản lý người dùng và phân quyền</h1>
              <div className="account"><strong>{me.fullName}</strong><span>{me.email}</span><RoleBadges roles={me.roles}/></div>
            </div>
            <button onClick={() => { sessionStorage.removeItem(TOKEN_KEY); setMe(null); }}>Đăng xuất</button>
          </div>
        </header>
        <main className="shell">
          <nav className="tabs" aria-label="Chức năng">
            {tabs.map(([id, title]) => <button key={id} aria-current={active === id ? "page" : undefined}
              onClick={() => setTab(id)}>{title}</button>)}
          </nav>
          {active === "users" && <Users me={me} notify={notify}/>}
          {active === "roles" && <Roles me={me} notify={notify} loadMe={loadMe}/>}
          {active === "profile" && <Profile me={me}/>}
        </main>
      </>}
    {toast && <p className={"toast" + (toast.success ? " success" : "")} role="status">{toast.message}</p>}
  </>;
}

function Login({ onSignIn }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await onSignIn(data.get("email").trim().toLowerCase(), data.get("password"));
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  };
  return <main className="login-layout">
    <section className="login-card">
      <div className="app-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
          <rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 1 1 8 0v3m-4 4v3"/>
        </svg>
      </div>
      <h1>Đăng nhập</h1>
      <p className="muted">Quản lý người dùng và phân quyền</p>
      <form onSubmit={submit}>
        <label className="field">Email<input name="email" type="email" autoComplete="username" required/></label>
        <label className="field">Mật khẩu<input name="password" type="password" autoComplete="current-password" required/></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary full" disabled={busy}>{busy ? "Đang đăng nhập…" : "Đăng nhập"}</button>
      </form>
    </section>
  </main>;
}

function RoleBadges({ roles }) {
  return <div className="badges">{roles.map((role) => <span key={role.id} className="badge">{role.name}</span>)}</div>;
}

function Profile({ me }) {
  return <section className="panel profile">
    <h2>Hồ sơ của tôi</h2>
    <dl>
      <dt>Họ và tên</dt><dd>{me.fullName}</dd>
      <dt>Email</dt><dd>{me.email}</dd>
      <dt>Số điện thoại</dt><dd>{me.phone ?? "Chưa thiết lập"}</dd>
      <dt>Vai trò</dt><dd><RoleBadges roles={me.roles}/></dd>
      <dt>Quyền hiệu lực</dt><dd>{me.permissions.length > 0
        ? <div className="badges">{me.permissions.map((permission) => <code className="badge" key={permission}>{permission}</code>)}</div>
        : "Không có quyền quản trị"}</dd>
    </dl>
  </section>;
}

function useListing(path, filters, notify) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [result, setResult] = useState({ data: [], meta: null });
  const [state, setState] = useState("loading");
  const [revision, setRevision] = useState(0);
  const reload = () => setRevision((value) => value + 1);

  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = search.trim();
      const nextQuery = trimmed.length >= 2 ? trimmed : "";
      if (query !== nextQuery) {
        setPage(1);
        setQuery(nextQuery);
      }
    }, 400);
    return () => clearTimeout(timer);
  }, [search, query]);

  useEffect(() => {
    const controller = new AbortController();
    setState("loading");
    const request = async () => {
      try {
        const { data } = await api.get(path, {
          signal: controller.signal,
          params: { page, limit, q: query || undefined, ...filters },
        });
        if (controller.signal.aborted) return;
        const lastPage = Math.max(1, data.meta.totalPages);
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setResult(data);
        setState("ready");
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error.status !== 401) notify(error.message);
        setState("error");
      }
    };
    void request();
    return () => controller.abort();
  }, [path, page, limit, query, filters, notify, revision]);

  return { ...result, state, page, setPage, limit, setLimit, search, setSearch, reload };
}

function Pagination({ listing }) {
  const { page, limit, meta, setPage, setLimit, state } = listing;
  const totalPages = Math.max(1, meta?.totalPages ?? 1);
  const disabled = state === "loading";
  return <div className="pagination">
    <label>Hiển thị <select value={limit} onChange={(event) => {
      setPage(1);
      setLimit(Number(event.target.value));
    }}>{[5, 10, 20].map((size) => <option key={size}>{size}</option>)}</select> dòng/trang</label>
    <span className="muted">Tổng {meta?.totalItems ?? 0}</span>
    <div className="buttons">
      <button disabled={disabled || page <= 1} onClick={() => setPage(page - 1)}>Trước</button>
      <span>Trang {page}/{totalPages}</span>
      <button disabled={disabled || page >= totalPages} onClick={() => setPage(page + 1)}>Sau</button>
    </div>
  </div>;
}

function TableMessage({ listing, count }) {
  return <tr><td className="table-message" colSpan={count}>
    {listing.state === "loading" ? "Đang tải…"
      : listing.state === "error" ? <button onClick={listing.reload}>Tải lại</button>
      : "Không có kết quả."}
  </td></tr>;
}

async function fetchAllRoles() {
  const params = { page: 1, limit: 100 };
  const { data: first } = await api.get("/roles", { params });
  const roles = [...first.data];
  for (let page = 2; page <= first.meta.totalPages; page++) {
    const { data } = await api.get("/roles", { params: { ...params, page } });
    roles.push(...data.data);
  }
  return roles;
}

function Users({ me, notify }) {
  const [status, setStatus] = useState("");
  const [roleId, setRoleId] = useState("");
  const [sort, setSort] = useState("-createdAt");
  const [catalog, setCatalog] = useState([]);
  const [editor, setEditor] = useState(undefined);
  const [assignment, setAssignment] = useState(null);
  const [action, setAction] = useState(null);
  const [busyRows, setBusyRows] = useState({});
  const readsRoles = can(me, "roles:read");
  const filters = React.useMemo(() => ({
    status: status || undefined,
    roleId: (readsRoles && roleId) || undefined,
    sort,
  }), [status, roleId, readsRoles, sort]);
  const listing = useListing("/users", filters, notify);

  useEffect(() => {
    if (!readsRoles) return;
    let current = true;
    const load = async () => {
      try {
        const roles = await fetchAllRoles();
        if (current) setCatalog(roles);
      } catch (error) {
        if (current && error.status !== 401) notify(error.message);
      }
    };
    void load();
    return () => { current = false; };
  }, [readsRoles, notify]);

  const filter = (setter) => (event) => {
    listing.setPage(1);
    setter(event.target.value);
  };
  const changeStatus = async (user) => {
    setBusyRows((current) => ({ ...current, [user.id]: true }));
    try {
      await api.patch(userPath(user.id), { status: user.status === "locked" ? "active" : "locked" });
      notify("Đã cập nhật trạng thái tài khoản.", true);
      listing.reload();
    } catch (error) {
      if (error.status !== 401) notify(error.message);
      if (error.status === 404) listing.reload();
    } finally {
      setBusyRows((current) => ({ ...current, [user.id]: false }));
    }
  };

  return <section className="panel">
    <div className="section-header">
      <h2>Người dùng</h2>
      {can(me, "users:create") && <button className="primary" onClick={() => setEditor(null)}>+ Thêm người dùng</button>}
    </div>
    <div className="filters">
      <input aria-label="Tìm người dùng" type="search" placeholder="Tìm theo họ tên, email…" value={listing.search} onChange={filter(listing.setSearch)}/>
      <select aria-label="Trạng thái" value={status} onChange={filter(setStatus)}>
        <option value="">Mọi trạng thái</option><option value="active">Hoạt động</option><option value="locked">Đã khóa</option>
      </select>
      {readsRoles && <select aria-label="Lọc vai trò" value={roleId} onChange={filter(setRoleId)}>
        <option value="">Mọi vai trò</option>
        {catalog.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
      </select>}
      <select aria-label="Sắp xếp người dùng" value={sort} onChange={filter(setSort)}>
        <option value="-createdAt">Mới nhất</option><option value="fullName">Họ tên A–Z</option>
        <option value="email">Email A–Z</option><option value="-lastLoginAt">Đăng nhập gần đây</option>
      </select>
    </div>
    <div className="table-wrap" tabIndex="0" aria-label="Bảng người dùng">
      <table>
        <thead><tr>{["STT", "Họ tên", "Email", "Vai trò", "Trạng thái", "Thao tác"].map((name) => <th key={name} scope="col">{name}</th>)}</tr></thead>
        <tbody>{listing.state !== "ready" || listing.data.length === 0 ? <TableMessage listing={listing} count={6}/>
          : listing.data.map((user, index) => {
            const own = user.id === me.id;
            const locked = user.status === "locked";
            return <tr key={user.id}>
              <td className="muted">{(listing.meta.page - 1) * listing.meta.limit + index + 1}</td>
              <td><strong>{user.fullName}</strong>{own && <small className="muted"> (bạn)</small>}</td>
              <td>{user.email}</td><td><RoleBadges roles={user.roles}/></td>
              <td><span className={"badge " + (locked ? "locked" : "active")}>{locked ? "Đã khóa" : "Hoạt động"}</span></td>
              <td><div className="buttons row-actions">
                {can(me, "users:update") && <button onClick={() => setEditor(user)}>Sửa</button>}
                {readsRoles && can(me, "roles:assign") && <button onClick={() => setAssignment(user)}>Vai trò</button>}
                {can(me, "users:update") && <button disabled={own || busyRows[user.id]} onClick={() => changeStatus(user)}>{locked ? "Mở khóa" : "Khóa"}</button>}
                {can(me, "users:delete") && <button className="danger" disabled={own} onClick={() => setAction(user)}>Xóa</button>}
              </div></td>
            </tr>;
          })}</tbody>
      </table>
    </div>
    <Pagination listing={listing}/>
    {editor !== undefined && <UserEditor user={editor} me={me} roles={catalog} notify={notify}
      onClose={() => setEditor(undefined)} onSaved={listing.reload}/>}
    {assignment && <RoleAssignment user={assignment} me={me} roles={catalog} notify={notify}
      onClose={() => setAssignment(null)} onSaved={listing.reload}/>}
    {action && <Confirm title="Xóa người dùng" name={action.fullName} request={() => api.delete(userPath(action.id))}
      notify={notify} onClose={() => setAction(null)} onSaved={listing.reload}/>}
  </section>;
}

function Dialog({ title, onClose, children, busy }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);

  return <dialog ref={dialog} onCancel={(event) => { event.preventDefault(); if (!busy) onClose(); }}
    aria-labelledby="modal-title">
    <div className="dialog-heading">
      <h2 id="modal-title">{title}</h2>
      <button className="close" type="button" aria-label="Đóng" disabled={busy} onClick={onClose}>×</button>
    </div>
    {children}
  </dialog>;
}

function FormActions({ onClose, busy, label = "Lưu", danger = false }) {
  return <div className="dialog-actions">
    <button type="button" onClick={onClose} disabled={busy}>Hủy</button>
    <button type="submit" className={danger ? "delete-button" : "primary"} disabled={busy}>
      {busy ? "Đang xử lý…" : label}
    </button>
  </div>;
}

function Field({ name, label, error, ...props }) {
  return <label className="field">{label}
    <input name={name} aria-invalid={Boolean(error)} aria-describedby={error ? name + "-error" : undefined} {...props}/>
    {error && <small className="error" id={name + "-error"}>{error}</small>}
  </label>;
}

function getFieldErrors(error, conflict, field) {
  const errors = {};
  for (const detail of error.details ?? []) {
    if (detail.field) errors[detail.field] = detail.message ?? error.message;
  }
  if (error.code === conflict) errors[field] = error.message;
  return errors;
}

function ToggleList({ fields, selected, onChange }) {
  return <div className="toggle-list">{fields.map(({ id, label, reason, description }) =>
    <label key={id} className="toggle">
      <input type="checkbox" checked={selected.includes(id)} disabled={Boolean(reason)}
        onChange={(event) => onChange(event.target.checked ? [...selected, id] : selected.filter((value) => value !== id))}/>
      <span>{label}{reason && <small className="muted"> · {reason}</small>}
        {description && <small className="toggle-description">{description}</small>}
      </span>
    </label>
  )}</div>;
}

function roleFields(roles, me, user) {
  return roles.map((role) => ({
    id: role.id,
    label: role.name,
    reason: user?.id === me.id && user.roles.some(({ id }) => id === role.id) ? "Không thể tự gỡ vai trò"
      : role.permissions.some((permission) => !can(me, permission)) ? "Vượt quyền" : "",
  }));
}

function UserEditor({ user, me, roles, onSaved, onClose, notify }) {
  const [selected, setSelected] = useState([]);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [busy, setBusy] = useState(false);
  const editing = Boolean(user);
  const submit = async (event) => {
    event.preventDefault();
    setServerError("");
    const form = new FormData(event.currentTarget);
    const payload = {
      email: form.get("email").trim().toLowerCase(),
      fullName: form.get("fullName").trim(),
      phone: form.get("phone").trim() || null,
    };
    const invalid = {};
    if (!emailPattern.test(payload.email)) invalid.email = "Email không hợp lệ.";
    if (payload.fullName.length < 2 || payload.fullName.length > 100) invalid.fullName = "Họ tên phải có 2–100 ký tự.";
    if (payload.phone && !phonePattern.test(payload.phone)) invalid.phone = "Hãy nhập số quốc tế theo dạng +84912345678.";
    if (!editing) {
      payload.password = form.get("password");
      if (!passwordPattern.test(payload.password)) invalid.password = "Cần ít nhất 8 ký tự, có chữ hoa, số và ký tự đặc biệt.";
      if (selected.length) payload.roleIds = selected;
    }
    setErrors(invalid);
    if (Object.keys(invalid).length) return;

    setBusy(true);
    try {
      if (editing) {
        const changed = Object.fromEntries(Object.entries(payload).filter(([key, value]) => value !== user[key]));
        if (Object.keys(changed).length === 0) {
          onClose();
          return;
        }
        await api.patch(userPath(user.id), changed);
      } else {
        await api.post("/users", payload);
      }
      notify(editing ? "Đã cập nhật người dùng." : "Đã thêm người dùng.", true);
      onSaved();
      onClose();
    } catch (error) {
      const mapped = getFieldErrors(error, "EMAIL_ALREADY_EXISTS", "email");
      setErrors(mapped);
      if (!Object.keys(mapped).length && error.status !== 401) setServerError(error.message);
      if (error.status === 404) { onSaved(); onClose(); }
    } finally {
      setBusy(false);
    }
  };
  return <Dialog title={editing ? "Sửa người dùng" : "Thêm người dùng"} onClose={onClose} busy={busy}>
    <form noValidate onSubmit={submit}>
      <Field name="email" label="Email *" type="email" defaultValue={user?.email} error={errors.email}/>
      <Field name="fullName" label="Họ tên *" defaultValue={user?.fullName} error={errors.fullName}/>
      <Field name="phone" label="Số điện thoại" type="tel" defaultValue={user?.phone ?? ""} error={errors.phone}/>
      {!editing && <Field name="password" label="Mật khẩu *" type="password" autoComplete="new-password" error={errors.password}/>}
      {!editing && can(me, "roles:assign") && roles.length > 0 && <fieldset>
        <legend>Vai trò</legend>
        <ToggleList fields={roleFields(roles, me)} selected={selected} onChange={setSelected}/>
        {errors.roleIds && <p className="error" role="alert">{errors.roleIds}</p>}
      </fieldset>}
      {serverError && <p className="error" role="alert">{serverError}</p>}
      <FormActions onClose={onClose} busy={busy}/>
    </form>
  </Dialog>;
}

function RoleAssignment({ user, me, roles, notify, onSaved, onClose }) {
  const original = user.roles.map(({ id }) => id);
  const [selection, setSelection] = useState(original);
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const changes = roles.filter(({ id }) => original.includes(id) !== selection.includes(id));
    if (!changes.length) { onClose(); return; }

    setBusy(true);
    try {
      const results = await Promise.allSettled(changes.map(({ id }) => {
        const path = userPath(user.id) + "/roles/" + id;
        return selection.includes(id) ? api.put(path) : api.delete(path);
      }));
      const errors = results.flatMap((result, index) => result.status === "rejected"
        ? [changes[index].name + ": " + result.reason.message] : []);
      notify(errors.length ? errors.join(" · ") : "Đã cập nhật vai trò.", !errors.length);
      onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return <Dialog title={"Vai trò của " + user.fullName} onClose={onClose} busy={busy}>
    <form onSubmit={submit}>
      <ToggleList fields={roleFields(roles, me, user)} selected={selection} onChange={setSelection}/>
      <FormActions onClose={onClose} busy={busy}/>
    </form>
  </Dialog>;
}

function Confirm({ title, name, request, notify, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const submit = async (event) => {
    event.preventDefault();
    setFailure("");
    setBusy(true);
    try {
      await request();
      notify("Đã xóa “" + name + "”.", true);
      onSaved();
      onClose();
    } catch (error) {
      if (error.status !== 401) setFailure(error.message);
      if (error.status === 404) { onSaved(); onClose(); }
    } finally {
      setBusy(false);
    }
  };
  return <Dialog title={title} onClose={onClose} busy={busy}>
    <form onSubmit={submit}>
      <p>Bạn có chắc muốn xóa <strong>{name}</strong>?</p>
      {failure && <p className="error" role="alert">{failure}</p>}
      <FormActions onClose={onClose} busy={busy} label="Xóa" danger/>
    </form>
  </Dialog>;
}

function Roles({ me, notify, loadMe }) {
  const [editor, setEditor] = useState(undefined);
  const [deleting, setDeleting] = useState(null);
  const filters = React.useMemo(() => ({ sort: "name" }), []);
  const listing = useListing("/roles", filters, notify);

  return <section className="panel">
    <div className="section-header">
      <h2>Vai trò</h2>
      {can(me, "roles:create") && <button className="primary" onClick={() => setEditor(null)}>+ Thêm vai trò</button>}
    </div>
    <div className="filters">
      <input type="search" aria-label="Tìm vai trò" placeholder="Tìm theo tên, mã…" value={listing.search}
        onChange={(event) => listing.setSearch(event.target.value)}/>
    </div>
    <div className="table-wrap" tabIndex="0" aria-label="Bảng vai trò">
      <table><thead><tr>{["Mã", "Tên vai trò", "Quyền", "Người dùng", "Loại", "Thao tác"].map((column) =>
        <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{listing.state !== "ready" || !listing.data.length ? <TableMessage listing={listing} count={6}/>
          : listing.data.map((role) => <tr key={role.id}>
            <td><code>{role.code}</code></td>
            <td><strong>{role.name}</strong>{role.description && <small className="description">{role.description}</small>}</td>
            <td><div className="badges permissions">{role.permissions.length ? role.permissions.map((permission) =>
              <code className="badge" key={permission}>{permission}</code>) : <span className="muted">Không có</span>}</div></td>
            <td>{role.userCount}</td><td><span className="badge">{role.isSystem ? "Hệ thống" : "Tùy chỉnh"}</span></td>
            <td><div className="buttons row-actions">
              {can(me, "roles:update") && <button onClick={() => setEditor(role)}>Sửa</button>}
              {!role.isSystem && can(me, "roles:delete") && <button className="danger" onClick={() => setDeleting(role)}>Xóa</button>}
            </div></td>
          </tr>)}</tbody>
      </table>
    </div>
    <Pagination listing={listing}/>
    {editor !== undefined && <RoleEditor role={editor} me={me} notify={notify} loadMe={loadMe}
      onSaved={listing.reload} onClose={() => setEditor(undefined)}/>}
    {deleting && <Confirm title="Xóa vai trò" name={deleting.name} request={() => api.delete(rolePath(deleting.id))}
      notify={notify} onClose={() => setDeleting(null)} onSaved={listing.reload}/>}
  </section>;
}

function RoleEditor({ role, me, notify, loadMe, onSaved, onClose }) {
  const [selected, setSelected] = useState(role?.permissions ?? []);
  const [catalog, setCatalog] = useState([]);
  const [loading, setLoading] = useState(can(me, "permissions:read"));
  const [catalogError, setCatalogError] = useState("");
  const [serverError, setServerError] = useState("");
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const readsPermissions = can(me, "permissions:read");
  const editsRole = Boolean(role);

  useEffect(() => {
    if (!readsPermissions) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const { data } = await api.get("/permissions", { signal: controller.signal });
        if (!controller.signal.aborted) setCatalog(data.data);
      } catch (error) {
        if (!controller.signal.aborted) setCatalogError(error.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [readsPermissions]);

  const submit = async (event) => {
    event.preventDefault();
    setServerError("");
    const form = new FormData(event.currentTarget);
    const payload = {
      name: form.get("name").trim(),
      description: form.get("description").trim(),
    };
    const invalid = {};
    if (payload.name.length < 2 || payload.name.length > 100) invalid.name = "Tên vai trò phải có 2–100 ký tự.";
    if (!editsRole) {
      payload.code = form.get("code").trim();
      if (!/^[a-z][a-z0-9-]{2,49}$/.test(payload.code)) invalid.code = "Dùng 3–50 ký tự gồm chữ thường, số, dấu gạch ngang. Bắt đầu bằng chữ.";
      payload.permissions = selected;
    }
    setErrors(invalid);
    if (Object.keys(invalid).length) return;

    setBusy(true);
    let saved = false;
    let attemptedPermissionUpdate = false;
    try {
      if (!editsRole) {
        await api.post("/roles", payload);
      } else {
        const changed = Object.fromEntries(Object.entries(payload).filter(([key, value]) => value !== role[key]));
        if (Object.keys(changed).length) {
          await api.patch(rolePath(role.id), changed);
          saved = true;
        }
        if (!role.isSystem && (selected.length !== role.permissions.length || selected.some((code) => !role.permissions.includes(code)))) {
          attemptedPermissionUpdate = true;
          await api.put(rolePath(role.id) + "/permissions", { permissions: selected });
        }
      }
      notify(editsRole ? "Đã cập nhật vai trò." : "Đã thêm vai trò.", true);
      onSaved();
      onClose();
    } catch (error) {
      const mapped = getFieldErrors(error, "ROLE_CODE_EXISTS", "code");
      setErrors(mapped);
      if (saved && attemptedPermissionUpdate) {
        notify("Thông tin vai trò đã lưu. Không thể cập nhật quyền: " + error.message);
      } else if (!Object.keys(mapped).length && error.status !== 401) setServerError(error.message);
      if (saved || error.status === 404) { onSaved(); onClose(); }
    } finally {
      setBusy(false);
      if (attemptedPermissionUpdate) {
        try {
          await loadMe();
        } catch (error) {
          if (error.status !== 401) notify(error.message);
        }
      }
    }
  };

  return <Dialog title={editsRole ? "Sửa vai trò" : "Thêm vai trò"} onClose={onClose} busy={busy}>
    <form noValidate onSubmit={submit}>
      {!editsRole && <Field name="code" label="Mã vai trò *" error={errors.code}/>}
      <Field name="name" label="Tên vai trò *" defaultValue={role?.name} error={errors.name}/>
      <Field name="description" label="Mô tả" defaultValue={role?.description} error={errors.description}/>
      {loading && <p role="status">Đang tải danh mục quyền…</p>}
      {catalogError && <p className="error" role="alert">{catalogError}</p>}
      {Array.from(new Set(catalog.map(({ resource }) => resource))).map((resource) => <fieldset key={resource}>
        <legend>{roleNames[resource] ?? resource}</legend>
        <ToggleList selected={selected} onChange={setSelected}
          fields={catalog.filter((permission) => permission.resource === resource).map((permission) => ({
            id: permission.code, label: permission.code, description: permission.description,
            reason: role?.isSystem ? "Vai trò hệ thống" : !can(me, permission.code) ? "Vượt quyền" : "",
          }))}/>
      </fieldset>)}
      {errors.permissions && <p className="error" role="alert">{errors.permissions}</p>}
      {serverError && <p className="error" role="alert">{serverError}</p>}
      <FormActions onClose={onClose} busy={busy || (!editsRole && (loading || Boolean(catalogError)))}/>
    </form>
  </Dialog>;
}

ReactDOM.createRoot(document.getElementById("root")).render(<App/>);
