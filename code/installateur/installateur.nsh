; Ajouts à l'installateur de Todo Mana.
; L'entrée de désinstallation (Panneau de configuration et « Applications installées ») est créée par electron-builder.
;
; Deux types d'installation, au choix de la personne :
; - « tous » : dans Program Files, avec l'accord d'un administrateur (registre HKLM) ;
; - « moi » : dans le dossier personnel, sans administrateur (registre HKCU).
; Une seule installation à la fois : passer de l'une à l'autre retire la première. Les données (%APPDATA%\Todo Mana) ne bougent jamais.
; Avec « tous », l'installateur se relance en administrateur (extension UAC). Ce compte peut être celui de quelqu'un d'autre :
; tout ce qui touche au profil de la personne connectée passe donc par UAC_AsUser_Call, qui s'exécute à son nom.

!include "getProcessInfo.nsh"
Var pid

; Numéro montré à la personne : 0.4.1011 devient 0.4.1.11 (même règle que shownVersion, dans src/coeur/versions.ts).
!searchparse "${VERSION}" "" V_A "." V_B "." V_C
!define /math V_3 ${V_C} / 1000
!define /math V_4 ${V_C} % 1000
!if ${V_C} == 0
  !define VERSION_AFFICHEE "${V_A}.${V_B}"
!else if ${V_3} == 0
  !define VERSION_AFFICHEE "${VERSION}"
!else if ${V_4} == 0
  !define VERSION_AFFICHEE "${V_A}.${V_B}.${V_3}"
!else
  !define VERSION_AFFICHEE "${V_A}.${V_B}.${V_3}.${V_4}"
!endif
!define CLE_DEMARRAGE "Software\Microsoft\Windows\CurrentVersion\Run"
; La version d'essai s'appelle « Todo Mana Essai » et s'installe à côté (src/coeur/identite.ts). Boutons des notifications : un numéro pour chacune.
!if "${PRODUCT_NAME}" == "Todo Mana Essai"
  !define CLE_NOTIFICATIONS "Software\Classes\CLSID\{A3F1D7B4-2E58-4C96-8B07-51E9C4D26F30}"
!else
  !define CLE_NOTIFICATIONS "Software\Classes\CLSID\{6B0E3C52-6D0C-4B0B-9A3D-7C1D5F2E8A41}"
!endif
; La version d'essai a un compte et la synchronisation. À définir aussi pour la version publique le jour où « open » de src/coeur/cloud.ts y devient vrai.
!if "${PRODUCT_NAME}" == "Todo Mana Essai"
  !define AVEC_COMPTE
!endif

; Tous les textes, en français, en anglais et en espagnol. Les titres des boutons cités doivent rester ceux de NSIS dans chaque langue.
!macro texte nom fr en es
  LangString ${nom} 1033 "${en}" ; en premier : NSIS prend la première langue rencontrée quand Windows est dans une autre
  LangString ${nom} 1036 "${fr}"
  LangString ${nom} 3082 "${es}"
!macroend
!insertmacro texte tTousBulle "${PRODUCT_NAME} est placé dans le dossier Program Files. Chaque personne qui a un compte sur ce PC peut l'ouvrir, et chacune garde ses propres tâches et notes.$\r$\n$\r$\nWindows demande l'accord d'un administrateur pour l'installer, puis pour chaque mise à jour et pour le désinstaller.$\r$\n$\r$\nÀ choisir si plusieurs personnes utilisent ce PC." "${PRODUCT_NAME} is placed in the Program Files folder. Everyone who has an account on this PC can open it, and each person keeps their own tasks and notes.$\r$\n$\r$\nWindows asks for an administrator’s approval to install it, then for each update and to uninstall it.$\r$\n$\r$\nChoose this if several people use this PC." "${PRODUCT_NAME} se coloca en la carpeta Program Files. Todas las personas que tienen una cuenta en este PC pueden abrirlo, y cada una conserva sus propias tareas y notas.$\r$\n$\r$\nWindows pide el permiso de un administrador para instalarlo, para cada actualización y para desinstalarlo.$\r$\n$\r$\nElige esta opción si varias personas usan este PC."
!insertmacro texte tMoiBulle "${PRODUCT_NAME} est placé dans votre dossier personnel. Les autres comptes de ce PC ne le voient pas.$\r$\n$\r$\nAucun mot de passe administrateur n'est demandé, ni pour l'installer, ni pour les mises à jour.$\r$\n$\r$\nÀ choisir si personne d'autre n'utilise ce PC, ou si vous n'avez pas de mot de passe administrateur." "${PRODUCT_NAME} is placed in your personal folder. The other accounts on this PC do not see it.$\r$\n$\r$\nNo administrator password is requested, neither to install it nor for updates.$\r$\n$\r$\nChoose this if nobody else uses this PC, or if you do not have an administrator password." "${PRODUCT_NAME} se coloca en tu carpeta personal. Las demás cuentas de este PC no lo ven.$\r$\n$\r$\nNo se pide ninguna contraseña de administrador, ni para instalarlo ni para las actualizaciones.$\r$\n$\r$\nElige esta opción si nadie más usa este PC, o si no tienes una contraseña de administrador."
!insertmacro texte tType "Type d'installation" "Type of installation" "Tipo de instalación"
!insertmacro texte tPourQui "Choisissez pour qui installer ${PRODUCT_NAME}." "Choose who to install ${PRODUCT_NAME} for." "Elige para quién instalar ${PRODUCT_NAME}."
!insertmacro texte tQuestion "Pour qui souhaitez-vous installer ${PRODUCT_NAME} ? Placez la souris sur un choix pour lire son explication." "Who would you like to install ${PRODUCT_NAME} for? Hover over a choice to read its explanation." "¿Para quién quieres instalar ${PRODUCT_NAME}? Pasa el ratón por una opción para leer su explicación."
!insertmacro texte tTous "Pour &tous les utilisateurs de ce PC (administrateur)" "For &all users of this PC (administrator)" "Para &todos los usuarios de este PC (administrador)"
!insertmacro texte tTousTitre "Pour tous les utilisateurs" "For all users" "Para todos los usuarios"
!insertmacro texte tMoi "Pour &moi uniquement (utilisateur « $R5 »)" "Only for &me (user “$R5”)" "Solo para &mí (usuario «$R5»)"
!insertmacro texte tMoiTitre "Pour moi uniquement" "Only for me" "Solo para mí"
!insertmacro texte tMoiRemplace "${PRODUCT_NAME} est déjà installé pour vous uniquement. Cette installation sera retirée et remplacée. Vos tâches et vos notes sont gardées." "${PRODUCT_NAME} is already installed for you only. That installation will be removed and replaced. Your tasks and notes are kept." "${PRODUCT_NAME} ya está instalado solo para ti. Esa instalación se quitará y se reemplazará. Tus tareas y notas se conservan."
!insertmacro texte tTousRemplace "${PRODUCT_NAME} est déjà installé pour tous les utilisateurs. Il sera remplacé par cette version. Vos tâches et vos notes sont gardées." "${PRODUCT_NAME} is already installed for all users. It will be replaced by this version. Your tasks and notes are kept." "${PRODUCT_NAME} ya está instalado para todos los usuarios. Se reemplazará por esta versión. Tus tareas y notas se conservan."
!insertmacro texte tTousRetire "${PRODUCT_NAME} est déjà installé pour tous les utilisateurs. Cette installation sera retirée, avec l'accord d'un administrateur : les autres personnes ne l'auront plus. Vos tâches et vos notes sont gardées." "${PRODUCT_NAME} is already installed for all users. That installation will be removed, with an administrator’s approval: other people will no longer have it. Your tasks and notes are kept." "${PRODUCT_NAME} ya está instalado para todos los usuarios. Esa instalación se quitará, con el permiso de un administrador: las demás personas ya no lo tendrán. Tus tareas y notas se conservan."
!insertmacro texte tMoiMeme "${PRODUCT_NAME} est déjà installé pour vous. Il sera remplacé par cette version. Vos tâches et vos notes sont gardées." "${PRODUCT_NAME} is already installed for you. It will be replaced by this version. Your tasks and notes are kept." "${PRODUCT_NAME} ya está instalado para ti. Se reemplazará por esta versión. Tus tareas y notas se conservan."
!insertmacro texte tRefus "L'accord d'un administrateur n'a pas été donné. Vous pouvez recommencer, ou choisir « Pour moi uniquement »." "The administrator’s approval was not given. You can try again, or choose “Only for me”." "No se ha dado el permiso de un administrador. Puedes volver a intentarlo o elegir «Solo para mí»."
!insertmacro texte tEchec "Windows n'a pas pu demander l'accord d'un administrateur (code $0). Vous pouvez recommencer, ou choisir « Pour moi uniquement »." "Windows could not ask for an administrator’s approval (code $0). You can try again, or choose “Only for me”." "Windows no ha podido pedir el permiso de un administrador (código $0). Puedes volver a intentarlo o elegir «Solo para mí»."
!insertmacro texte tDroits "Ce compte n'a pas les droits d'administrateur. Vous pouvez recommencer avec un autre compte, ou choisir « Pour moi uniquement »." "This account does not have administrator rights. You can try again with another account, or choose “Only for me”." "Esta cuenta no tiene permisos de administrador. Puedes volver a intentarlo con otra cuenta o elegir «Solo para mí»."
!insertmacro texte tDossier "Ce dossier demande l'accord d'un administrateur. Choisissez un autre dossier, ou cliquez sur « Précédent » et choisissez « Pour tous les utilisateurs de ce PC »." "This folder requires an administrator’s approval. Choose another folder, or click “Back” and choose “For all users of this PC”." "Esta carpeta requiere el permiso de un administrador. Elige otra carpeta, o haz clic en «Atrás» y elige «Para todos los usuarios de este PC»."
!insertmacro texte tCommune "${PRODUCT_NAME} est déjà installé pour tous les utilisateurs de ce PC, et cette installation n'a pas pu être retirée. Il faut l'accord d'un administrateur.$\r$\n$\r$\nRien n'a été changé. Relancez l'installateur pour recommencer." "${PRODUCT_NAME} is already installed for all users of this PC, and that installation could not be removed. An administrator’s approval is required.$\r$\n$\r$\nNothing has been changed. Run the installer again to retry." "${PRODUCT_NAME} ya está instalado para todos los usuarios de este PC, y esa instalación no se ha podido quitar. Hace falta el permiso de un administrador.$\r$\n$\r$\nNo se ha cambiado nada. Vuelve a abrir el instalador para intentarlo de nuevo."
!insertmacro texte tDesinstaller "Désinstaller ${PRODUCT_NAME}" "Uninstall ${PRODUCT_NAME}" "Desinstalar ${PRODUCT_NAME}"
!insertmacro texte tDonnees "Choisissez ce que deviennent vos données sur ce PC." "Choose what happens to your data on this PC." "Elige qué pasa con tus datos en este PC."
!insertmacro texte tGarder "&Conserver mes données et mes réglages" "&Keep my data and my settings" "&Conservar mis datos y mi configuración"
!insertmacro texte tGarderTexte "Vous les retrouverez si vous réinstallez ${PRODUCT_NAME}. Si vous aviez choisi un code à l'ouverture, il est conservé et vos données restent chiffrées. Sans code, une personne qui utilise votre session Windows peut les lire." "You will find them again if you reinstall ${PRODUCT_NAME}. If you had chosen a code on opening, it is kept and your data stays encrypted. Without a code, someone using your Windows account can read them." "Los encontrarás si vuelves a instalar ${PRODUCT_NAME}. Si habías elegido un código al abrir, se conserva y tus datos siguen cifrados. Sin código, una persona que use tu sesión de Windows puede leerlos."
!insertmacro texte tEffacer "&Supprimer mes données et mes réglages" "&Delete my data and my settings" "&Eliminar mis datos y mi configuración"
!insertmacro texte tEffacerTexte "Vos tâches, vos notes, vos pense-bêtes, vos fichiers joints, vos réglages et votre code sont effacés de ce PC. Ce choix est définitif." "Your tasks, notes, sticky notes, attached files, settings and code are erased from this PC. This cannot be undone." "Tus tareas, notas, notas adhesivas, archivos adjuntos, configuración y código se borran de este PC. Esta acción es definitiva."
!insertmacro texte tPortee "Ce choix concerne uniquement les données de ${PRODUCT_NAME} sur ce PC. Les sauvegardes que vous avez enregistrées dans vos dossiers ne sont pas supprimées." "This choice only concerns the data of ${PRODUCT_NAME} on this PC. The backups you saved in your folders are not deleted." "Esta elección solo afecta a los datos de ${PRODUCT_NAME} en este PC. Las copias de seguridad que guardaste en tus carpetas no se eliminan."
!insertmacro texte tPorteeCompte " Les données synchronisées avec votre compte ne sont pas touchées : elles restent en ligne et sur vos autres appareils." " The data synced with your account is not affected: it stays online and on your other devices." " Los datos sincronizados con tu cuenta no se tocan: siguen en línea y en tus otros dispositivos."
!insertmacro texte tPorteeAutres " Les données des autres personnes qui utilisent ce PC sont conservées dans tous les cas." " The data of the other people who use this PC is kept in all cases." " Los datos de las demás personas que usan este PC se conservan en todos los casos."
!insertmacro texte tBouton "&Désinstaller" "&Uninstall" "&Desinstalar"
!insertmacro texte tSansSauvegarde "Sans sauvegarde, vous ne pourrez pas les retrouver." "Without a backup, you will not be able to get it back." "Sin una copia de seguridad, no podrás recuperarlos."
!insertmacro texte tSansCopie "Sans sauvegarde ni synchronisation, vous ne pourrez pas les retrouver." "Without a backup or sync, you will not be able to get it back." "Sin una copia de seguridad ni sincronización, no podrás recuperarlos."
!insertmacro texte tDefinitif "Supprimer définitivement vos données de ${PRODUCT_NAME} sur ce PC ?$\r$\n$\r$\n$1" "Permanently delete your ${PRODUCT_NAME} data on this PC?$\r$\n$\r$\n$1" "¿Eliminar definitivamente tus datos de ${PRODUCT_NAME} en este PC?$\r$\n$\r$\n$1"
!insertmacro texte tReste "Une partie de vos données n'a pas pu être supprimée. Redémarrez ce PC, puis supprimez vous-même ce dossier :$\r$\n$\r$\n$APPDATA\${PRODUCT_NAME}" "Part of your data could not be deleted. Restart this PC, then delete this folder yourself:$\r$\n$\r$\n$APPDATA\${PRODUCT_NAME}" "Una parte de tus datos no se ha podido eliminar. Reinicia este PC y después elimina tú esta carpeta:$\r$\n$\r$\n$APPDATA\${PRODUCT_NAME}"

; La langue. Todo Mana la garde dans le fichier « langue » de ses données (src/windows/langue.ts).
; - Première installation : la personne choisit, celle de Windows est proposée ; Todo Mana s'ouvrira dans cette langue.
; - Déjà installé : celle de Todo Mana, sans question. Des données sans ce fichier viennent d'une version qui n'existait qu'en français.
!macro langueConnue
  SetShellVarContext current
  ClearErrors
  FileOpen $0 "$APPDATA\${PRODUCT_NAME}\langue" r
  ${ifNot} ${Errors}
    FileRead $0 $1
    FileClose $0
    StrCpy $1 $1 2
    ${if} $1 == "fr"
      StrCpy $LANGUAGE 1036
    ${elseIf} $1 == "en"
      StrCpy $LANGUAGE 1033
    ${elseIf} $1 == "es"
      StrCpy $LANGUAGE 3082
    ${endIf}
  ${elseIf} ${FileExists} "$APPDATA\${PRODUCT_NAME}\todomana.db"
  ${orIf} ${FileExists} "$APPDATA\${PRODUCT_NAME}\cloud.db"
  ${orIf} ${FileExists} "$APPDATA\${PRODUCT_NAME}\cle-des-donnees.json"
    StrCpy $LANGUAGE 1036
  ${endIf}
  ClearErrors
  ${if} $installMode == "all"
    SetShellVarContext all
  ${endIf}
!macroend

; Fermer d'abord Todo Mana proprement, pour que ses pense-bêtes reviennent ensuite à leur place.
!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    ${if} $installMode == "CurrentUser"
    ${andIfNot} ${Silent}
      Call retirerVersionCommune
    ${endIf}
  !endif
  ${if} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    nsExec::Exec /TIMEOUT=8000 '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quitter'
    Pop $0
    Sleep 1500
  ${endIf}
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
!macroend

; La page « pour qui ? » d'electron-builder est remplacée par la nôtre, juste avant : elle ne fait plus qu'appliquer le choix.
!macro customInstallMode
  !ifndef BUILD_UNINSTALLER
    ${if} $choix == "tous"
      StrCpy $isForceMachineInstall "1"
    ${elseIf} $choix == "moi"
      StrCpy $isForceCurrentInstall "1"
    ${endIf}
  !endif
!macroend

; Mise à jour lancée par l'application, sans écran, quand elle est installée pour tous : Windows demande l'accord d'un administrateur.
; S'il est refusé, rien n'est installé et Todo Mana se rouvre.
!macro customInit
  ${if} ${UAC_IsInnerInstance}
    ; Fenêtre relancée en administrateur : la langue choisie dans la première.
    !insertmacro UAC_AsUser_GetGlobalVar $LANGUAGE
  ${elseIfNot} ${Silent}
    !insertmacro langueConnue
    ${if} $hasPerMachineInstallation != "1"
    ${andIf} $hasPerUserInstallation != "1"
      Push ""
      Push 1036
      Push "Français"
      Push 1033
      Push "English"
      Push 3082
      Push "Español"
      Push A
      LangDLL::LangDialog "${PRODUCT_NAME}" "Langue · Language · Idioma"
      Pop $0
      ${if} $0 == "cancel"
        SetErrorLevel 1
        Quit
      ${endIf}
      StrCpy $LANGUAGE $0
      StrCpy $langueChoisie "oui"
    ${endIf}
  ${endIf}
  ${if} ${Silent}
  ${andIf} $installMode == "all"
  ${andIfNot} ${UAC_IsAdmin}
    !insertmacro UAC_RunElevated
    ${if} $0 = 0
    ${andIf} $1 = 1
    ${andIf} $2 <> 0x666666
      SetErrorLevel $2
    ${else}
      ${if} ${isForceRun}
      ${andIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
        Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}"'
      ${endIf}
      SetErrorLevel 2
    ${endIf}
    Quit
  ${endIf}
!macroend

!macro customUnInit
  ${if} ${UAC_IsInnerInstance}
    !insertmacro UAC_AsUser_GetGlobalVar $LANGUAGE
  ${elseIfNot} ${Silent}
    !insertmacro langueConnue
  ${endIf}
!macroend

!macro customWelcomePage
  Var langueChoisie
  Var choix
  Var choixTous
  Var choixMoi
  Var choixEtat
  Var bulleTous
  Var bulleMoi
  Var choixPasse
  !define RETOUR_AU_CHOIX 0x666667

  Page custom choixAfficher choixValider

  Function choixAfficher
    ; Fenêtre relancée en administrateur : le choix est déjà fait.
    ${if} ${UAC_IsInnerInstance}
    ${orIf} ${isUpdated}
    ${orIf} ${isForAllUsers}
    ${orIf} ${isForCurrentUser}
      ${if} $installMode == "all"
        StrCpy $choix "tous"
      ${else}
        StrCpy $choix "moi"
      ${endIf}
      ; Deuxième passage : la personne a cliqué sur « Précédent ». On rend la main à la première fenêtre, qui montre à nouveau le choix.
      ${if} $choixPasse == "oui"
      ${andIf} ${UAC_IsInnerInstance}
        SetErrorLevel ${RETOUR_AU_CHOIX}
        Quit
      ${endIf}
      StrCpy $choixPasse "oui"
      Abort
    ${endIf}

    ; Le dossier de chaque choix, en tenant compte d'une installation existante.
    StrCpy $R9 $installMode
    !insertmacro setInstallModePerAllUsers
    StrCpy $R7 $INSTDIR
    !insertmacro setInstallModePerUser
    StrCpy $R8 $INSTDIR
    ${if} $choix == ""
      StrCpy $choix "moi"
      ${if} $R9 == "all"
        StrCpy $choix "tous"
      ${endIf}
    ${endIf}

    StrCpy $bulleTous "$(tTousBulle)"
    StrCpy $bulleMoi "$(tMoiBulle)"

    !insertmacro MUI_HEADER_TEXT "$(tType)" "$(tPourQui)"
    nsDialogs::Create 1018
    Pop $R6
    InitPluginsDir
    File "/oname=$PLUGINSDIR\info.ico" "${PROJECT_DIR}\images\info.ico"
    System::Call "advapi32::GetUserName(t.R5, *i ${NSIS_MAX_STRLEN})i"

    ${NSD_CreateLabel} 0u 0u 300u 18u "$(tQuestion)"
    Pop $0

    ${NSD_CreateRadioButton} 8u 24u 214u 12u "$(tTous)"
    Pop $choixTous
    ${NSD_CreateLabel} 20u 37u 270u 10u "$R7"
    Pop $R3
    ${NSD_CreateIcon} 226u 24u 11u 11u ""
    Pop $R4
    ${NSD_OnClick} $R4 choixLireTous
    StrCpy $R0 "$(tTousTitre)"
    StrCpy $R1 $bulleTous
    Call choixBulle

    ${NSD_CreateRadioButton} 8u 58u 214u 12u "$(tMoi)"
    Pop $choixMoi
    ${NSD_CreateLabel} 20u 71u 270u 10u "$R8"
    Pop $R3
    ${NSD_CreateIcon} 226u 58u 11u 11u ""
    Pop $R4
    ${NSD_OnClick} $R4 choixLireMoi
    StrCpy $R0 "$(tMoiTitre)"
    StrCpy $R1 $bulleMoi
    Push $choixTous
    StrCpy $choixTous $choixMoi
    Call choixBulle
    Pop $choixTous

    ${NSD_CreateLabel} 0u 94u 300u 42u ""
    Pop $choixEtat

    ${NSD_OnClick} $choixTous choixChange
    ${NSD_OnClick} $choixMoi choixChange
    ${if} $choix == "tous"
      ${NSD_Check} $choixTous
      ${NSD_SetFocus} $choixTous
    ${else}
      ${NSD_Check} $choixMoi
      ${NSD_SetFocus} $choixMoi
    ${endIf}
    Call choixEcrireEtat
    nsDialogs::Show
  FunctionEnd

  ; Dessine le « i » ($R4) et attache l'info-bulle (titre $R0, texte $R1) au bouton ($choixTous), au dossier ($R3) et au « i ».
  Function choixBulle
    System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\info.ico", i ${IMAGE_ICON}, i 16, i 16, i ${LR_LOADFROMFILE})p.r0'
    SendMessage $R4 ${STM_SETIMAGE} ${IMAGE_ICON} $0
    ; WS_POPUP | TTS_ALWAYSTIP | TTS_NOPREFIX, au premier plan
    System::Call 'user32::CreateWindowEx(i 8, t "tooltips_class32", p 0, i 0x80000003, i 0x80000000, i 0x80000000, i 0x80000000, i 0x80000000, p $HWNDPARENT, p 0, p 0, p 0)p.R2'
    SendMessage $R2 0x418 0 340 ; TTM_SETMAXTIPWIDTH
    SendMessage $R2 0x403 2 32000 ; reste affichée 32 secondes, le maximum de Windows
    SendMessage $R2 0x403 3 250 ; apparaît après un quart de seconde
    SendMessage $R2 0x421 1 "STR:$R0" ; TTM_SETTITLEW, avec le symbole d'information
    Push $R3
    Push $R4
    Push $choixTous
    StrCpy $1 0
    ${do}
      Pop $0
      ; TTTOOLINFOW : TTF_IDISHWND | TTF_SUBCLASS
      System::Call '*(i 44, i 0x11, p R6, p r0, i 0, i 0, i 0, i 0, p 0, w R1, p 0)p.r2'
      SendMessage $R2 0x432 0 $2 ; TTM_ADDTOOLW
      System::Free $2
      IntOp $1 $1 + 1
    ${loopUntil} $1 = 3
  FunctionEnd

  ; Un clic sur le « i » affiche la même explication, pour les écrans tactiles.
  Function choixLireTous
    Pop $0
    MessageBox MB_OK|MB_ICONINFORMATION "$bulleTous"
  FunctionEnd
  Function choixLireMoi
    Pop $0
    MessageBox MB_OK|MB_ICONINFORMATION "$bulleMoi"
  FunctionEnd

  Function choixChange
    Pop $0
    Call choixEcrireEtat
  FunctionEnd

  ; Dit ce qui arrivera à une installation existante, et met le bouclier de Windows sur « Suivant » si un accord sera demandé.
  Function choixEcrireEtat
    ReadRegStr $R0 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
    ReadRegStr $R1 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
    GetDlgItem $R2 $HWNDPARENT 1
    StrCpy $1 ""
    ${NSD_GetState} $choixTous $0
    ${if} $0 = ${BST_CHECKED}
      ${if} $R1 != ""
        StrCpy $1 "$(tMoiRemplace)"
      ${elseIf} $R0 != ""
        StrCpy $1 "$(tTousRemplace)"
      ${endIf}
      ${ifNot} ${UAC_IsAdmin}
        SendMessage $R2 ${BCM_SETSHIELD} 0 1
      ${endIf}
    ${else}
      ${if} $R0 != ""
        StrCpy $1 "$(tTousRetire)"
      ${elseIf} $R1 != ""
        StrCpy $1 "$(tMoiMeme)"
      ${endIf}
      SendMessage $R2 ${BCM_SETSHIELD} 0 0
    ${endIf}
    ${NSD_SetText} $choixEtat "$1"
  FunctionEnd

  Function choixValider
    ${NSD_GetState} $choixTous $0
    ${if} $0 <> ${BST_CHECKED}
      StrCpy $choix "moi"
      Return
    ${endIf}
    StrCpy $choix "tous"
    ${if} ${UAC_IsAdmin}
      Return
    ${endIf}
    ; Relancer l'installateur en administrateur. Celui-ci attend, caché, et rend service à l'autre au nom de la personne connectée.
    ShowWindow $HWNDPARENT ${SW_HIDE}
    !insertmacro UAC_RunElevated
    ${if} $0 = 0
    ${andIf} $1 = 1
    ${andIf} $2 <> 0x666666
    ${andIf} $2 <> ${RETOUR_AU_CHOIX}
      SetErrorLevel $2
      Quit
    ${endIf}
    ShowWindow $HWNDPARENT ${SW_SHOW}
    BringToFront
    ${if} $0 = 0
    ${andIf} $2 = ${RETOUR_AU_CHOIX}
      Call choixEcrireEtat
    ${elseIf} $0 = 1223
      ${NSD_SetText} $choixEtat "$(tRefus)"
    ${elseIf} $0 <> 0
      ${NSD_SetText} $choixEtat "$(tEchec)"
    ${else}
      ${NSD_SetText} $choixEtat "$(tDroits)"
    ${endIf}
    Abort
  FunctionEnd

  ; Dossier choisi à la main : sans administrateur, Windows refuse d'écrire dans Program Files et dans son propre dossier.
  Function .onVerifyInstDir
    Push $0
    Push $1
    Push $2
    StrCpy $2 "$(^DirText)"
    ${if} $installMode == "CurrentUser"
    ${andIfNot} ${UAC_IsAdmin}
      StrLen $1 "$PROGRAMFILES64"
      StrCpy $0 $INSTDIR $1
      ${if} $0 == "$PROGRAMFILES64"
        StrCpy $2 ""
      ${endIf}
      StrLen $1 "$WINDIR"
      StrCpy $0 $INSTDIR $1
      ${if} $0 == "$WINDIR"
        StrCpy $2 ""
      ${endIf}
    ${endIf}
    FindWindow $0 "#32770" "" $HWNDPARENT
    GetDlgItem $0 $0 1006
    ${if} $2 == ""
      ${NSD_SetText} $0 "$(tDossier)"
      Pop $2
      Pop $1
      Pop $0
      Abort
    ${endIf}
    ${NSD_SetText} $0 "$2"
    Pop $2
    Pop $1
    Pop $0
  FunctionEnd

  ; Installation pour tous : retire celle qui était réservée à la personne connectée. $R0 : 0 si tout va bien.
  Function retirerVersionPersonnelle
    InitPluginsDir
    Push "HKEY_CURRENT_USER"
    Call uninstallOldVersion
  FunctionEnd

  ; Installation pour une seule personne : retire celle qui était commune, avec l'accord d'un administrateur.
  Function retirerVersionCommune
    ReadRegStr $R8 HKLM "${UNINSTALL_REGISTRY_KEY}" UninstallString
    ${if} $R8 == ""
      Return
    ${endIf}
    Push $R8
    Call GetInQuotes
    Pop $R9
    ${ifNot} ${FileExists} "$R9"
      Return
    ${endIf}
    ClearErrors
    ExecShell "runas" "$R9" "/S /KEEP_APP_DATA /allusers --updated"
    ${ifNot} ${Errors}
      ; Le désinstallateur continue de son côté : la clé du Registre disparaît quand il a fini. Deux minutes au plus.
      StrCpy $R7 0
      ${do}
        Sleep 500
        IntOp $R7 $R7 + 1
        ReadRegStr $R8 HKLM "${INSTALL_REGISTRY_KEY}" InstallLocation
        ${if} $R8 == ""
          Return
        ${endIf}
      ${loopUntil} $R7 > 240
    ${endIf}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(tCommune)"
    SetErrorLevel 2
    Quit
  FunctionEnd

  ; Au nom de la personne connectée : garde la langue qu'elle a choisie, si la question a été posée.
  Function garderLangue
    ${if} $langueChoisie != "oui"
      Return
    ${endIf}
    StrCpy $1 "en"
    ${if} $LANGUAGE == 1036
      StrCpy $1 "fr"
    ${elseIf} $LANGUAGE == 3082
      StrCpy $1 "es"
    ${endIf}
    SetShellVarContext current
    CreateDirectory "$APPDATA\${PRODUCT_NAME}"
    FileOpen $0 "$APPDATA\${PRODUCT_NAME}\langue" w
    FileWrite $0 $1
    FileClose $0
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
  FunctionEnd

  ; Démarrage avec Windows, s'il est activé : suit le programme dans son nouveau dossier ($R6).
  Function suivreDemarrage
    ReadRegStr $R7 HKCU "${CLE_DEMARRAGE}" "${PRODUCT_NAME}"
    ${if} $R7 != ""
      WriteRegStr HKCU "${CLE_DEMARRAGE}" "${PRODUCT_NAME}" '"$R6\${APP_EXECUTABLE_FILENAME}" --demarrage'
    ${endIf}
  FunctionEnd
!macroend

; Après le retrait de l'ancienne version commune (contrôle d'electron-builder repris tel quel), retirer aussi l'installation personnelle.
!macro customUnInstallCheck
  ${if} ${Errors}
    DetailPrint `Uninstall was not successful. Not able to launch uninstaller!`
    StrCpy $R0 0
  ${endIf}
  ${if} $R0 = 0
  ${andIf} $installMode == "all"
  ${andIf} ${UAC_IsInnerInstance}
    !insertmacro UAC_AsUser_Call Function retirerVersionPersonnelle ${UAC_SYNCREGISTERS}
    ; La suite du modèle relit cette clé, puis lance ce qu'elle nomme avec les droits d'administrateur, alors que tout programme de la personne peut l'écrire. La version personnelle est déjà retirée : la clé ne sert plus.
    ${if} $R0 = 0
      DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
    ${endIf}
  ${endIf}
  ${if} $R0 <> 0
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(uninstallFailed): $R0"
    SetErrorLevel 2
    Quit
  ${endIf}
!macroend

!macro customInstall
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion" "${VERSION_AFFICHEE}"
  StrCpy $R6 $INSTDIR
  ${if} $installMode == "all"
    ; Ce fichier dit à l'application que ses mises à jour demandent un administrateur (src/windows/updates.ts).
    FileOpen $0 "$INSTDIR\resources\pour-tous" w
    FileClose $0
  ${endIf}
  ${if} ${UAC_IsInnerInstance}
    !insertmacro UAC_AsUser_Call Function suivreDemarrage ${UAC_SYNCREGISTERS}
    !insertmacro UAC_AsUser_Call Function garderLangue ${UAC_SYNCREGISTERS}
  ${else}
    Call suivreDemarrage
    Call garderLangue
  ${endIf}
!macroend

; Désinstallation : garder ses données et ses réglages, ou les supprimer (2026-12-27). « Conserver » est choisi au départ.
; Cette page remplace l'accueil. Elle n'apparaît jamais pendant une mise à jour ni en mode silencieux : les données sont alors gardées.
!macro customUnWelcomePage
  Var donnees
  Var donneesGarder
  Var donneesEffacer

  UninstPage custom un.donneesAfficher un.donneesValider

  Function un.donneesAfficher
    ${if} ${isUpdated}
      Abort
    ${endIf}
    ; Installée pour tous : cette fenêtre va se relancer en administrateur, et c'est l'autre qui pose la question.
    ${if} $hasPerMachineInstallation == "1"
    ${andIf} $hasPerUserInstallation == "0"
    ${andIfNot} ${UAC_IsAdmin}
      Abort
    ${endIf}
    !insertmacro MUI_HEADER_TEXT "$(tDesinstaller)" "$(tDonnees)"
    nsDialogs::Create 1018
    Pop $0

    ${NSD_CreateRadioButton} 0u 0u 300u 12u "$(tGarder)"
    Pop $donneesGarder
    ${NSD_CreateLabel} 12u 13u 288u 27u "$(tGarderTexte)"
    Pop $0

    ${NSD_CreateRadioButton} 0u 45u 300u 12u "$(tEffacer)"
    Pop $donneesEffacer
    ${NSD_CreateLabel} 12u 58u 288u 18u "$(tEffacerTexte)"
    Pop $0

    StrCpy $1 "$(tPortee)"
    !ifdef AVEC_COMPTE
      StrCpy $1 "$1$(tPorteeCompte)"
    !endif
    ${if} $hasPerMachineInstallation == "1"
      StrCpy $1 "$1$(tPorteeAutres)"
    ${endIf}
    ${NSD_CreateLabel} 0u 88u 300u 50u "$1"
    Pop $0

    ${if} $donnees == "effacer"
      ${NSD_Check} $donneesEffacer
      ${NSD_SetFocus} $donneesEffacer
    ${else}
      ${NSD_Check} $donneesGarder
      ${NSD_SetFocus} $donneesGarder
    ${endIf}
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:$(tBouton)"
    nsDialogs::Show
  FunctionEnd

  Function un.donneesValider
    StrCpy $donnees "garder"
    ${NSD_GetState} $donneesEffacer $0
    ${if} $0 = ${BST_CHECKED}
      StrCpy $1 "$(tSansSauvegarde)"
      !ifdef AVEC_COMPTE
        StrCpy $1 "$(tSansCopie)"
      !endif
      MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "$(tDefinitif)" IDYES effacer
        Abort
      effacer:
      StrCpy $donnees "effacer"
    ${endIf}
  FunctionEnd
!macroend

!macro customHeader
  BrandingText "${PRODUCT_NAME} ${VERSION_AFFICHEE}"
  !ifdef BUILD_UNINSTALLER
    ; Au nom de la personne connectée. $R1 : « effacer » pour supprimer aussi ses données.
    Function un.nettoyer
      ; Quitter le dossier du programme : sinon, Windows refuserait de le supprimer.
      SetOutPath $TEMP
      SetShellVarContext current
      ; Ne plus démarrer avec Windows.
      DeleteRegValue HKCU "${CLE_DEMARRAGE}" "${PRODUCT_NAME}"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "${PRODUCT_NAME}"
      DeleteRegKey HKCU "${CLE_NOTIFICATIONS}"
      ; Installateurs gardés pour les mises à jour (plus de 100 Mo).
      RMDir /r "$LOCALAPPDATA\${APP_PACKAGE_NAME}-updater"
      ${if} $R1 == "effacer"
        ; Un fichier peut rester pris quelques secondes après la fermeture du programme.
        StrCpy $R3 0
        ${do}
          RMDir /r "$APPDATA\${PRODUCT_NAME}"
          ${ifNot} ${FileExists} "$APPDATA\${PRODUCT_NAME}\*.*"
            ${exitDo}
          ${endIf}
          Sleep 500
          IntOp $R3 $R3 + 1
        ${loopUntil} $R3 > 10
        ${if} ${FileExists} "$APPDATA\${PRODUCT_NAME}\*.*"
          MessageBox MB_OK|MB_ICONEXCLAMATION|MB_TOPMOST|MB_SETFOREGROUND "$(tReste)" /SD IDOK
        ${endIf}
      ${endIf}
    FunctionEnd
  !endif
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    ; La page n'a pas été montrée (mode silencieux) : les données sont gardées.
    StrCpy $R1 "garder"
    ${if} $donnees == "effacer"
      StrCpy $R1 "effacer"
    ${endIf}
    ${if} ${UAC_IsInnerInstance}
      !insertmacro UAC_AsUser_Call Function un.nettoyer ${UAC_SYNCREGISTERS}
      ; Le compte administrateur prêté garde ses propres données.
      StrCpy $R1 "garder"
    ${endIf}
    Call un.nettoyer
    ; La suite du désinstallateur doit retrouver le Registre et les raccourcis communs.
    ${if} $installMode == "all"
      SetShellVarContext all
    ${endIf}
  ${endIf}
!macroend
