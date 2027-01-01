// Sous Wine : lance un programme avec le jeton « limité » de Windows, comme un compte ordinaire avant l'accord d'un administrateur.
// x86_64-w64-mingw32-gcc -municode compte-limite.c -o compte-limite.exe -ladvapi32
#include <windows.h>
int wmain(int c, wchar_t **v) {
  HANDLE t, p; DWORD l; TOKEN_LINKED_TOKEN k = {0}; STARTUPINFOW si = {sizeof si}; PROCESS_INFORMATION pi; wchar_t cmd[4000] = L"";
  if (c < 2 || !OpenProcessToken(GetCurrentProcess(), TOKEN_ALL_ACCESS, &t) || !GetTokenInformation(t, TokenLinkedToken, &k, sizeof k, &l)) return 1;
  if (!DuplicateTokenEx(k.LinkedToken, TOKEN_ALL_ACCESS, 0, SecurityImpersonation, TokenPrimary, &p)) return 1;
  // Guillemets seulement si besoin : NSIS ne reconnaît pas « /S » entre guillemets.
  for (int i = 1; i < c; i++) { int q = wcschr(v[i], L' ') != 0; if (q) wcscat(cmd, L"\""); wcscat(cmd, v[i]); wcscat(cmd, q ? L"\" " : L" "); }
  if (!CreateProcessAsUserW(p, 0, cmd, 0, 0, 1, 0, 0, 0, &si, &pi)) return 1;
  WaitForSingleObject(pi.hProcess, INFINITE); GetExitCodeProcess(pi.hProcess, &l); return l;
}
