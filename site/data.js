/* طبقة بيانات صغيرة: مفيش اتصال خارجي إلا لو provider اتغيّر صراحةً. */
window.BH_DATA = window.BH_DATA || {provider: "none", endpoint: ""};
(() => {
const KEY = "bh-outbox-v1";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { return []; } };
const write = list => { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch {} };
window.bhData = {
  async save(kind, record) {
    const item = {kind, record, at: new Date().toISOString()};
    const cfg = window.BH_DATA;
    if (cfg.provider === "sheets" && cfg.endpoint) {
      try {
        await fetch(cfg.endpoint, {method: "POST", mode: "no-cors", headers: {"Content-Type": "text/plain"}, body: JSON.stringify(item)});
        return {ok: true, sent: true};
      } catch { /* نكمّل ونخزّن محليًا */ }
    }
    write([...read(), item]);
    return {ok: true, sent: false};
  },
  pending: () => read()
};
})();
