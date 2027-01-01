// Faux centre de notifications de Windows, pour lire le XML envoyé par Electron et rejouer un clic dans Wine.
#define INITGUID
#include <windows.h>
#include <objbase.h>
#include <stdio.h>
#include <string>
#include <map>
typedef void* HS;
static LPCWSTR (WINAPI *Raw)(HS, UINT32*); static HRESULT (WINAPI *Mk)(LPCWSTR, UINT32, HS*);
static void lg(const std::wstring& s) { FILE* f = _wfopen(L"C:\\toast.log", L"ab"); if (!f) return; int n = WideCharToMultiByte(CP_UTF8, 0, s.c_str(), -1, 0, 0, 0, 0); std::string b(n, 0); WideCharToMultiByte(CP_UTF8, 0, s.c_str(), -1, &b[0], n, 0, 0); fwrite(b.data(), 1, n - 1, f); fputc('\n', f); fclose(f); }
static std::wstring hs(HS h) { UINT32 n; LPCWSTR p = Raw(h, &n); return std::wstring(p, n); }
static std::wstring g2s(REFIID r) { wchar_t b[64]; StringFromGUID2(r, b, 64); return b; }
struct Obj;
struct Itf { void** vt; Obj* o; };
struct Obj { void* act = 0; std::map<std::wstring,std::wstring> in; LONG ref = 1; std::wstring cls, xml, tag; std::map<std::wstring, Itf*> its; };
typedef Itf* T;
static HRESULT WINAPI QI(T t, REFIID r, void** out) {
  auto k = g2s(r); auto i = t->o->its.find(k);
  if (i != t->o->its.end()) { *out = i->second; t->o->ref++; return S_OK; }
  if (IsEqualIID(r, IID_IUnknown) || k == L"{AF86E2E0-B12D-4C6A-9C5A-D7AA65101E90}" || k == L"{94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90}") { *out = t; t->o->ref++; return S_OK; }
  lg(L"QI inconnu " + t->o->cls + L" " + k); *out = 0; return E_NOINTERFACE; }
static ULONG WINAPI AR(T t) { return ++t->o->ref; } static ULONG WINAPI RL(T t) { return --t->o->ref; }
static HRESULT WINAPI Iids(T, ULONG* n, IID** p) { *n = 0; *p = 0; return S_OK; }
static HRESULT WINAPI Name(T t, HS* h) { return Mk(t->o->cls.c_str(), t->o->cls.size(), h); } static HRESULT WINAPI Trust(T, int* v) { *v = 0; return S_OK; }
static HRESULT WINAPI Ok(T) { return S_OK; }
static void add(Obj* o, const wchar_t* iid, std::initializer_list<void*> m) { void** v = (void**)calloc(40, sizeof(void*)); void* b[] = {(void*)QI, (void*)AR, (void*)RL, (void*)Iids, (void*)Name, (void*)Trust}; for (int i = 0; i < 6; i++) v[i] = b[i]; int i = 6; for (auto f : m) v[i++] = f; for (; i < 40; i++) v[i] = (void*)Ok; o->its[iid] = new Itf{v, o}; }
static T first(Obj* o, const wchar_t* iid) { return o->its[iid]; }
// ---- XML
static HRESULT WINAPI LoadXml(T t, HS h) { t->o->xml = hs(h); return S_OK; }
static Obj* mkXml() { Obj* o = new Obj; o->cls = L"Windows.Data.Xml.Dom.XmlDocument"; add(o, L"{6CD0E74E-EE65-4489-9EBF-CA43E87BA637}", {(void*)LoadXml}); add(o, L"{F7F3A506-1E87-42D6-BCFB-B8C809FA5494}", {}); return o; }
// ---- notification
static HRESULT WINAPI RegA(T t, void* h, INT64* tok) { if (h) ((IUnknown*)h)->AddRef(); t->o->act = h; *tok = 7; return S_OK; }
static HRESULT WINAPI GetArgs(T t, HS* h) { return Mk(t->o->xml.c_str(), t->o->xml.size(), h); }
static IUnknown* factory; static void* hooked; static BYTE saved[14]; static CRITICAL_SECTION cs;
typedef HRESULT (WINAPI *RCO)(REFCLSID, IUnknown*, DWORD, DWORD, DWORD*);
static void patch(void* at, const void* b) { DWORD o; VirtualProtect(at, 14, PAGE_EXECUTE_READWRITE, &o); memcpy(at, b, 14); VirtualProtect(at, 14, o, &o); }
static HRESULT WINAPI MyReg(REFCLSID c, IUnknown* u, DWORD a, DWORD b, DWORD* r);
static void hook() { BYTE j[14] = {0xff, 0x25, 0, 0, 0, 0}; void* f = (void*)MyReg; memcpy(j + 6, &f, 8); patch(hooked, j); }
static HRESULT WINAPI MyReg(REFCLSID c, IUnknown* u, DWORD a, DWORD b, DWORD* r) { lg(L"classe inscrite " + g2s(c)); if (g2s(c).find(L"6B0E3C52") != std::wstring::npos) { u->AddRef(); factory = u; } patch(hooked, saved); HRESULT x = ((RCO)hooked)(c, u, a, b, r); hook(); return x; }
static HRESULT WINAPI PutTag(T t, HS h) { t->o->tag = hs(h); return S_OK; }
static HRESULT WINAPI Reg(T, void* h, INT64* tok) { if (h) ((IUnknown*)h)->AddRef(); *tok = 7; return S_OK; }
static HRESULT WINAPI NewToast(T, T xml, T* out) { Obj* o = new Obj; o->cls = L"Windows.UI.Notifications.ToastNotification"; o->xml = xml->o->xml;
  add(o, L"{997E2675-059E-4E60-8B06-1760917C8B80}", {(void*)Ok, (void*)Ok, (void*)Ok, (void*)Reg, (void*)Ok, (void*)RegA, (void*)Ok, (void*)Reg, (void*)Ok});
  add(o, L"{9DFB9FD1-143A-490E-90BF-B9FBA7132DE7}", {(void*)PutTag}); add(o, L"{15154935-28EA-4727-88E9-C58680E2D118}", {}); *out = first(o, L"{997E2675-059E-4E60-8B06-1760917C8B80}"); return S_OK; }
struct Data { LPCWSTR k, v; };
struct Cb : IUnknown { virtual HRESULT WINAPI Activate(LPCWSTR, LPCWSTR, const Data*, ULONG) = 0; };
static T last;
static DWORD WINAPI Click(void*) { CoInitializeEx(0, COINIT_MULTITHREADED); // C:\clic.txt : « com ou evt|arguments|clé|valeur » en UTF-8
  for (;;) { Sleep(300); FILE* f = _wfopen(L"C:\\clic.txt", L"rb"); if (!f) continue; char b[2000] = {0}; fread(b, 1, 1999, f); fclose(f); _wremove(L"C:\\clic.txt"); wchar_t w[2000]; MultiByteToWideChar(CP_UTF8, 0, b, -1, w, 2000);
    wchar_t *how = w, *a = wcschr(w, L'|'); *a++ = 0; wchar_t *k = wcschr(a, L'|'), *v = 0; if (k) { *k++ = 0; v = wcschr(k, L'|'); if (v) *v++ = 0; } HRESULT r = 1; wchar_t m[200];
    if (!wcscmp(how, L"com")) { IID i; IIDFromString(L"{53E31837-6600-4A81-9395-75CFFE746F94}", &i); Cb* cb = 0; IClassFactory* cf = 0; if (factory) { factory->QueryInterface(IID_IClassFactory, (void**)&cf); r = cf->CreateInstance(0, i, (void**)&cb); } swprintf(m, 200, L"clic com : creation %08lx", r); lg(m); if (cb) { Data d{k ? k : L"", v ? v : L""}; r = cb->Activate(L"com.todomana.app", a, &d, v ? 1 : 0); } }
    else if (last->o->act) { Obj* e = new Obj; e->cls = L"Windows.UI.Notifications.ToastActivatedEventArgs"; e->xml = a; add(e, L"{E3BF92F3-C197-436F-8265-0625824F8DAC}", {(void*)GetArgs}); typedef HRESULT (WINAPI *Inv)(void*, void*, void*); r = ((Inv)(*(void***)last->o->act)[3])(last->o->act, last, first(e, L"{E3BF92F3-C197-436F-8265-0625824F8DAC}")); }
    swprintf(m, 200, L"clic : retour %08lx", r); lg(m); } }
static HRESULT WINAPI Show(T, T n) { last = n; lg(L"MONTREE tag=" + n->o->tag + L"\n" + n->o->xml); static bool on; if (!on) { on = true; CreateThread(0, 0, Click, 0, 0, 0); } return S_OK; }
static HRESULT WINAPI Hide(T, T n) { lg(L"RETIREE tag=" + n->o->tag); return S_OK; }
static HRESULT WINAPI Setting(T, int* v) { *v = 0; return S_OK; }
static HRESULT WINAPI Notifier(T, HS id, T* out) { lg(L"notifier " + hs(id)); Obj* o = new Obj; o->cls = L"Windows.UI.Notifications.ToastNotifier"; add(o, L"{75927B93-03F3-41EC-91D3-6E5BAC1B38E7}", {(void*)Show, (void*)Hide, (void*)Setting}); *out = first(o, L"{75927B93-03F3-41EC-91D3-6E5BAC1B38E7}"); return S_OK; }
static HRESULT WINAPI Rem(T, HS a, HS b, HS c) { lg(L"RETIREE du centre " + hs(a) + L" " + hs(b)); return S_OK; }
static HRESULT WINAPI Hist(T, T* out) { Obj* o = new Obj; o->cls = L"Windows.UI.Notifications.ToastNotificationHistory"; add(o, L"{5CADDC63-01D3-4C97-986F-0533483FEE14}", {(void*)Ok, (void*)Ok, (void*)Rem, (void*)Rem}); *out = first(o, L"{5CADDC63-01D3-4C97-986F-0533483FEE14}"); return S_OK; }
static HRESULT WINAPI Act(T, T* out) { Obj* o = mkXml(); *out = first(o, L"{F7F3A506-1E87-42D6-BCFB-B8C809FA5494}"); return S_OK; }
extern "C" __declspec(dllexport) HRESULT WINAPI DllGetActivationFactory(HS cls, void** out) {
  HMODULE m = GetModuleHandleW(L"combase.dll"); Raw = (decltype(Raw))GetProcAddress(m, "WindowsGetStringRawBuffer"); Mk = (decltype(Mk))GetProcAddress(m, "WindowsCreateString");
  if (!hooked) { hooked = (void*)GetProcAddress(m, "CoRegisterClassObject"); memcpy(saved, hooked, 14); hook(); } auto n = hs(cls); lg(L"classe " + n); Obj* o = new Obj; o->cls = n; const wchar_t* AF = L"{00000035-0000-0000-C000-000000000046}"; add(o, AF, {(void*)Act});
  if (n.find(L"ToastNotificationManager") != n.npos) { add(o, L"{50AC103F-D235-4598-BBEF-98FE4D1A3AD4}", {(void*)Ok, (void*)Notifier}); add(o, L"{7AB93C52-0E48-4750-BA9D-1A4113981847}", {(void*)Hist}); }
  else if (n.find(L"ToastNotification") != n.npos) add(o, L"{04124B20-82C6-4229-B109-FD9ED4662B53}", {(void*)NewToast});
  *out = first(o, AF); return S_OK; }
extern "C" __declspec(dllexport) HRESULT WINAPI DllCanUnloadNow() { return S_FALSE; }
