// Sous Wine : advapi32 pour l'extension UAC de NSIS. Le niveau d'intégrité suit le jeton, et une fenêtre relancée (« /UAC: ») est administrateur,
// sauf si le fichier /tmp/essai/refus existe.
// i686-w64-mingw32-gcc -shared fakead32.c fakead32.def -o FAKEAD32.dll -ladvapi32 -static-libgcc
#include <windows.h>
BOOL WINAPI F(HANDLE t, TOKEN_INFORMATION_CLASS k, void *b, DWORD n, DWORD *l) asm("_GetTokenInformationX@20");
BOOL WINAPI F(HANDLE t, TOKEN_INFORMATION_CLASS k, void *b, DWORD n, DWORD *l) {
  BOOL r = GetTokenInformation(t, k, b, n, l);
  if (r && k == TokenIntegrityLevel) {
    TOKEN_ELEVATION e = {0}; DWORD x; GetTokenInformation(t, TokenElevation, &e, sizeof e, &x);
    BOOL ok = wcsstr(GetCommandLineW(), L"/UAC:") && GetFileAttributesW(L"Z:\\tmp\\essai\\refus") == INVALID_FILE_ATTRIBUTES;
    if (!e.TokenIsElevated && !ok) *GetSidSubAuthority(((TOKEN_MANDATORY_LABEL *)b)->Label.Sid, 0) = SECURITY_MANDATORY_MEDIUM_RID;
  }
  return r;
}
BOOL WINAPI DllMain(HINSTANCE h, DWORD r, void *p) { return TRUE; }
