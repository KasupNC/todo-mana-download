package com.todomana.app

import android.app.Activity
import android.app.UiModeManager
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatDelegate
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import com.getcapacitor.BridgeActivity
import com.getcapacitor.CapConfig
import com.getcapacitor.JSObject
import com.getcapacitor.WebViewListener
import org.json.JSONObject

/** Une page de l'interface (src/mobile) dans une activité. Le module « Natif » lui donne accès au téléphone. */
abstract class Ecran : BridgeActivity() {
  /** Ce que la page doit montrer en premier : une tâche, une page, un pense-bête. Lu une seule fois. */
  private var target: JSObject? = null
  /** L'image de démarrage reste jusqu'au premier affichage de la page, trois secondes au plus. */
  private var painted = false
  /** La langue de la page ouverte : elle ne change qu'en la relançant. */
  private var spoken = ""

  override fun onCreate(savedInstanceState: Bundle?) {
    val since = SystemClock.elapsedRealtime()
    val splash = installSplashScreen(); splash.setKeepOnScreenCondition { !painted && SystemClock.elapsedRealtime() - since < 3000 }
    if (Build.VERSION.SDK_INT < 31) theme(this, getSharedPreferences("ecran", MODE_PRIVATE).getString("theme", "").orEmpty())
    (application as? Appli)?.relire(); spoken = Langue.tag
    val bars = JSONObject().put("insetsHandling", "css").put("initialViewportFitValueHint", "cover")
    config = CapConfig.Builder(this).setBackgroundColor(if (night()) "#13111B" else "#EEECF4").setLoggingEnabled(BuildConfig.DEBUG).setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
      .setAllowMixedContent(false).setStartPath("/?lang=$spoken").setPluginsConfiguration(JSONObject().put("SystemBars", bars)).create()
    registerPlugin(NatifPlugin::class.java)
    // La page n'est jamais restaurée dans un ancien état : elle repart de ce qui est enregistré.
    super.onCreate(null)
    // Capacitor relit toujours la dernière demande : une page relancée, par exemple dans une autre langue, ne doit pas rouvrir la tâche d'une ancienne notification.
    target = null; if (savedInstanceState == null) read(intent)
    // Android peut arrêter la page pour reprendre de la mémoire. Tout est déjà enregistré : on la rouvre, au lieu de fermer l'application. Sauf si elle s'arrête dès l'ouverture.
    bridge?.addWebViewListener(object : WebViewListener() {
      override fun onRenderProcessGone(view: WebView?, detail: RenderProcessGoneDetail?): Boolean { if (SystemClock.elapsedRealtime() - since < 10_000) return false; if (!isFinishing) recreate(); return true }
    })
    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) { override fun handleOnBackPressed() { if (natif()?.back() != true) leave() } })
  }
  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) { super.onConfigurationChanged(newConfig); speak() }
  /** Relance la page si la langue a changé. Tout est déjà enregistré. */
  fun speak() { (application as? Appli)?.relire(); if (spoken != Langue.tag && !isFinishing) recreate() }
  override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); read(intent); if (target != null) natif()?.go() }
  /** Capacitor garde l'historique et l'état de la page ; Todo Mana n'en a pas besoin. */
  override fun onSaveInstanceState(outState: Bundle) { super.onSaveInstanceState(outState); outState.clear(); outState.putBoolean("ouvert", true) }

  protected open fun read(intent: Intent?) {
    // Depuis la liste des applications récentes, Android rend l'ancienne demande : la notification a déjà été ouverte.
    if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
    val to = JSObject(); for (k in listOf(TASK, VIEW, PIN)) intent.getStringExtra(k)?.let { to.put(k, it) }
    if (intent.getBooleanExtra(ADD, false)) to.put(ADD, true)
    if (to.length() > 0) target = to
  }
  fun take(): JSObject? = target.also { target = null }
  fun painted() { painted = true }
  fun night(): Boolean = night(this)
  open val role: String get() = "main"
  open fun leave() { moveTaskToBack(true) }
  private fun natif(): NatifPlugin? = bridge?.getPlugin("Natif")?.instance as? NatifPlugin

  companion object {
    const val TASK = "task"; const val VIEW = "view"; const val PIN = "pin"; const val ADD = "add"
    fun night(activity: Activity): Boolean = activity.resources.configuration.uiMode and android.content.res.Configuration.UI_MODE_NIGHT_MASK == android.content.res.Configuration.UI_MODE_NIGHT_YES
    /** Clair, sombre, ou comme le téléphone : pour l'image de démarrage, les menus d'Android et les barres du haut et du bas. */
    fun theme(activity: Activity, theme: String) {
      if (Build.VERSION.SDK_INT >= 31) activity.getSystemService(UiModeManager::class.java).setApplicationNightMode(when (theme) { "clair" -> UiModeManager.MODE_NIGHT_NO; "sombre" -> UiModeManager.MODE_NIGHT_YES; else -> UiModeManager.MODE_NIGHT_AUTO })
      else AppCompatDelegate.setDefaultNightMode(when (theme) { "clair" -> AppCompatDelegate.MODE_NIGHT_NO; "sombre" -> AppCompatDelegate.MODE_NIGHT_YES; else -> AppCompatDelegate.MODE_NIGHT_FOLLOW_SYSTEM })
    }
  }
}

class MainActivity : Ecran() {
  /** On quitte Todo Mana, le plus souvent pour l'écran d'accueil : les widgets retirés s'en vont, une fois leur dernier texte affiché. */
  override fun onStop() { super.onStop(); if (!isChangingConfigurations) { val app = applicationContext; Suites.later(700) { Widgets.sweep(app) } } }
  companion object { const val TASK = Ecran.TASK; const val VIEW = Ecran.VIEW; const val PIN = Ecran.PIN; const val ADD = Ecran.ADD }
}

/** « Nouveau widget » : Android l'ouvre quand on pose un widget « Pense-bête » depuis l'écran d'accueil. */
class ChoixActivity : Ecran() {
  override val role = "choix"
  val widget: Int get() = intent?.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID) ?: AppWidgetManager.INVALID_APPWIDGET_ID
  private val answer get() = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget)
  override fun onCreate(savedInstanceState: Bundle?) { setResult(RESULT_CANCELED, answer); super.onCreate(savedInstanceState); if (widget == AppWidgetManager.INVALID_APPWIDGET_ID) finish() }
  /** Sans choix, Android ne pose pas le widget. */
  override fun leave() { setResult(RESULT_CANCELED, answer); finish() }
  fun choose(pin: String) { val id = widget; val app = applicationContext; Suites.later { Widgets.attach(app, id, pin) }; setResult(RESULT_OK, answer); finish() }
}
