/* عميل الاتصال بالخادم (REST API Client) */
(function () {
  const TOKEN_KEY = 'dar_albarakah_token';
  let memToken = '';

  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || memToken; } catch { return memToken; }
  }

  function setToken(token) {
    memToken = token || '';
    try {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    } catch {}
  }

  async function request(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(path, {
      ...options,
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });
    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    const data = isJson ? await res.json() : await res.text();
    if (!res.ok) {
      const msg = (data && data.error) ? data.error : 'تعذر الاتصال بالخادم';
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  window.API = {
    getToken,
    setToken,
    get: (p) => request(p, { method: 'GET' }),
    post: (p, body) => request(p, { method: 'POST', body }),
    put: (p, body) => request(p, { method: 'PUT', body }),
    del: (p) => request(p, { method: 'DELETE' }),
    downloadCsv: async () => {
      const res = await fetch('/api/export/csv', { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error('تعذر تصدير التقرير');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'dar-albarakah-report.csv';
      a.click();
      URL.revokeObjectURL(url);
    }
  };
})();
